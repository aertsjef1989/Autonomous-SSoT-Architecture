/**
 * apps-script/sheets-career-sync.gs
 * Mirrors Financial OS apps-script/sync-webhook.gs (Pattern B Snapshot Upsert)
 * Triggers: On change + Every 15 minutes | Script Properties: VERCEL_CAREER_SYNC_URL, SYNC_WEBHOOK_SECRET
 */
function syncCareerSheetToSupabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  const webhookUrl = props.getProperty("VERCEL_CAREER_SYNC_URL");
  const secret = props.getProperty("SYNC_WEBHOOK_SECRET");
  if (!webhookUrl || !secret) throw new Error("Missing VERCEL_CAREER_SYNC_URL or SYNC_WEBHOOK_SECRET.");

  const sheet = ss.getSheetByName("Sheet1");
  const lastRow = sheet.getLastRow();
  const rawRows = lastRow >= 15 ? sheet.getRange(15, 1, lastRow - 14, 16).getValues() : [];
  const applications = rawRows
    .map((r, idx) => ({
      sheet_row_index: 15 + idx,
      company: String(r[0] || "").trim(),
      title: String(r[2] || "").trim(),
      location: String(r[3] || "").trim(),
      status: String(r[7] || "To Apply").trim().toLowerCase().replace(/\s+/g, "_"),
      track: String(r[13] || "Track B").trim() === "Track A" ? "Track A" : "Track B",
      source_ats: String(r[14] || "").trim() || null,
    }))
    .filter((a) => a.company && a.title);

  UrlFetchApp.fetch(webhookUrl, {
    method: "post",
    contentType: "application/json",
    headers: { "x-sync-secret": secret },
    payload: JSON.stringify({ source: "google_sheets_career", applications }),
    muteHttpExceptions: true,
  });
}
