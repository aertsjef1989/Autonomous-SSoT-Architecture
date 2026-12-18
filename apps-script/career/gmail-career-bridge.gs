/**
 * apps-script/gmail-career-bridge.gs
 * Zero-Expiry 1-Hour Gmail Status Bridge -> POST /api/career/gmail-webhook
 * Script Properties: VERCEL_GMAIL_WEBHOOK_URL, SYNC_WEBHOOK_SECRET, TRACKER_SHEET_NAME
 */
function syncCareerGmailUpdates() {
  const props = PropertiesService.getScriptProperties();
  const webhookUrl = props.getProperty("VERCEL_GMAIL_WEBHOOK_URL");
  const syncSecret = props.getProperty("SYNC_WEBHOOK_SECRET");
  const sheetName = props.getProperty("TRACKER_SHEET_NAME") || "Job Application Tracker";
  if (!webhookUrl || !syncSecret) throw new Error("Missing VERCEL_GMAIL_WEBHOOK_URL or SYNC_WEBHOOK_SECRET.");

  const files = DriveApp.getFilesByName(sheetName);
  if (!files.hasNext()) throw new Error("Sheet not found: " + sheetName);
  const ss = SpreadsheetApp.open(files.next());
  const values = ss.getSheetByName("Sheet1").getDataRange().getValues();
  const activeCompanies = new Set();

  for (let i = 14; i < values.length; i++) {
    const company = String(values[i][0] || "").trim();
    const progress = String(values[i][7] || "").trim().toLowerCase();
    if (company && (progress === "applied" || progress === "interviewing" || progress === "assessment")) {
      activeCompanies.add(company);
    }
  }
  if (activeCompanies.size === 0) return;

  const terms = Array.from(activeCompanies).map((c) => '"' + c.replace(/"/g, "") + '"').join(" OR ");
  const threads = GmailApp.search(`newer_than:2h (${terms}) -category:promotions -category:social`, 0, 20);
  const events = [];

  for (const thread of threads) {
    const msgs = thread.getMessages();
    const latest = msgs[msgs.length - 1];
    const fromRaw = latest.getFrom() || "";
    if (fromRaw.toLowerCase().includes("aertsjef1989@gmail.com")) continue;
    const domainMatch = fromRaw.match(/@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const senderDomain = domainMatch ? domainMatch[1].toLowerCase() : "unknown";
    const plainBody = (latest.getPlainBody() || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1200);
    events.push({
      gmailMessageId: latest.getId(),
      gmailThreadId: thread.getId(),
      senderDomain,
      subject: String(latest.getSubject() || "").slice(0, 200),
      plainBody,
      receivedAt: latest.getDate().toISOString(),
    });
  }
  if (events.length === 0) return;

  const res = UrlFetchApp.fetch(webhookUrl, {
    method: "post",
    contentType: "application/json",
    headers: { "x-sync-secret": syncSecret },
    payload: JSON.stringify({ source: "gmail_apps_script_v1", trackedCompanies: Array.from(activeCompanies), events }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error("Gmail webhook HTTP " + res.getResponseCode() + ": " + res.getContentText());
  }
}
