import 'server-only';
import { google } from 'googleapis';

function getSheetsClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !rawKey) return null;
  const auth = new google.auth.JWT({
    email,
    key: rawKey.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

/**
 * 2-Way Google Sheets Mirror (CAREER_SHEETS_SPREADSHEET_ID, Sheet1 A:P) preserving top KPI/RAG formulas.
 * Silently no-ops if credentials or spreadsheet ID are unset.
 */
export async function appendCareerMatchToSheet(row: {
  company: string;
  title: string;
  location: string;
  fitScore: number;
  summary: string;
  applyUrl: string;
  status: string;
  cvPdfUrl: string;
  pubDateIso: string;
  track: 'Track A' | 'Track B';
  sourceAts: string;
}): Promise<string | null> {
  const spreadsheetId = (process.env.CAREER_SHEETS_SPREADSHEET_ID ?? '').trim();
  const sheets = getSheetsClient();
  if (!spreadsheetId || !sheets) return null;

  const safeUrl = (u: string) => u.replace(/"/g, '%22');
  const values = [
    [
      row.company,
      'Direct In-House',
      row.title,
      row.location,
      `${row.fitScore >= 90 ? 'Very High' : 'High'} (${row.fitScore}%)`,
      row.summary.slice(0, 260),
      `=HYPERLINK("${safeUrl(row.applyUrl)}","View Listing")`,
      row.status,
      '',
      `${row.fitScore}%`,
      row.cvPdfUrl ? `=HYPERLINK("${safeUrl(row.cvPdfUrl)}","Download PDF")` : '',
      row.pubDateIso.slice(0, 10),
      '',
      row.track,
      row.sourceAts,
      new Date().toISOString().slice(0, 16),
    ],
  ];

  const res = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: 'Sheet1!A15:P',
    valueInputOption: 'USER_ENTERED',
    requestBody: { values },
  });
  return res.data.updates?.updatedRange ?? null;
}

export async function updateCareerStatusInSheet(
  sheetRowIndex: number,
  statusLabel: string,
  gmailSyncIso?: string
): Promise<void> {
  const spreadsheetId = (process.env.CAREER_SHEETS_SPREADSHEET_ID ?? '').trim();
  const sheets = getSheetsClient();
  if (!spreadsheetId || !sheets || !sheetRowIndex) return;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `Sheet1!H${sheetRowIndex}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[statusLabel]] },
  });
  if (gmailSyncIso) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `Sheet1!P${sheetRowIndex}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[gmailSyncIso.slice(0, 16)]] },
    });
  }
}
