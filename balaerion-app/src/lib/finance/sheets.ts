import 'server-only';
import { google } from 'googleapis';

export interface LedgerWriteRow {
  transaction_date: string;
  description: string;
  flow_type: string;
  category: string;
  payment_source: string;
  amount_eur: number;
  flex_status: string;
  irs_tag: string;
  receipt_path?: string | null;
}

function getSheetsClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !rawKey) {
    throw new Error('Missing Google Service Account credentials.');
  }
  const auth = new google.auth.JWT({
    email,
    key: rawKey.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

export async function appendRowsToLedgerSheet(rows: LedgerWriteRow[]) {
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error('Missing GOOGLE_SHEETS_SPREADSHEET_ID.');

  const sheets = getSheetsClient();
  const colA = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Ledger!A5:A',
  });

  const existing = colA.data.values ?? [];
  let nextRow = 5 + existing.length;

  const data = rows.flatMap((r) => {
    const rowIdx = nextRow++;
    return [
      {
        range: `Ledger!A${rowIdx}`,
        values: [[r.transaction_date]],
      },
      {
        range: `Ledger!D${rowIdx}:J${rowIdx}`,
        values: [[
          r.description,
          r.flow_type,
          r.category,
          r.payment_source,
          Math.abs(r.amount_eur),
          r.flex_status || 'N/A',
          r.irs_tag || 'Non-Deductible',
        ]],
      },
    ];
  });

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data,
    },
  });

  return { startRow: nextRow - rows.length, count: rows.length };
}

export async function pullFullLedgerFromSheet() {
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error('Missing GOOGLE_SHEETS_SPREADSHEET_ID.');

  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Ledger!A5:J',
    valueRenderOption: 'UNFORMATTED_VALUE',
  });

  const rows = res.data.values ?? [];
  return rows
    .map((r, idx) => {
      const rawDate = r[0];
      let isoDate = '';
      if (typeof rawDate === 'number') {
        const epoch = new Date(Date.UTC(1899, 11, 30));
        epoch.setUTCDate(epoch.getUTCDate() + rawDate);
        isoDate = epoch.toISOString().slice(0, 10);
      } else if (rawDate) {
        isoDate = String(rawDate).slice(0, 10);
      }
      return {
        sheets_row_num: 5 + idx,
        transaction_date: isoDate,
        description: String(r[3] ?? '').trim(),
        flow_type: String(r[4] ?? '').trim(),
        category: String(r[5] ?? '').trim(),
        payment_source: String(r[6] ?? '').trim(),
        amount_eur: Number(r[7]) || 0,
        flex_status: String(r[8] ?? 'N/A').trim(),
        irs_tag: String(r[9] ?? 'Non-Deductible').trim(),
      };
    })
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.transaction_date) && t.amount_eur > 0);
}
