/**
 * Add this function to your existing Google Sheets Apps Script project (Code.gs).
 * Set Script Properties (Project Settings -> Script Properties):
 *   VERCEL_SYNC_URL = https://your-app.vercel.app/api/sync/from-sheets
 *   SYNC_WEBHOOK_SECRET = <same secret as Vercel env>
 * Then add two Triggers:
 *   1. On change -> syncSheetToSupabase
 *   2. Time-driven (Every 15 minutes) -> syncSheetToSupabase
 */
function syncSheetToSupabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  const webhookUrl = props.getProperty('VERCEL_SYNC_URL');
  const secret = props.getProperty('SYNC_WEBHOOK_SECRET');
  if (!webhookUrl || !secret) return;

  const ledger = ss.getSheetByName('Ledger');
  const lastRow = ledger.getLastRow();
  const rawRows = lastRow >= 5 ? ledger.getRange(5, 1, lastRow - 4, 10).getValues() : [];

  const transactions = rawRows
    .map((r, idx) => ({
      sheets_row_num: 5 + idx,
      transaction_date: r[0] ? Utilities.formatDate(new Date(r[0]), 'Europe/Lisbon', 'yyyy-MM-dd') : null,
      description: String(r[3] || '').trim(),
      flow_type: String(r[4] || '').trim(),
      category: String(r[5] || '').trim(),
      payment_source: String(r[6] || '').trim(),
      amount_eur: Number(r[7]) || 0,
      flex_status: String(r[8] || 'N/A').trim(),
      irs_tag: String(r[9] || 'Non-Deductible').trim()
    }))
    .filter(t => t.transaction_date && t.amount_eur > 0);

  UrlFetchApp.fetch(webhookUrl, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-sync-secret': secret },
    payload: JSON.stringify({ source: 'google_sheets', transactions }),
    muteHttpExceptions: true
  });
}
