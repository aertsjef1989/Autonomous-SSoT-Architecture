import Papa from 'papaparse';
import type { LedgerWriteRow } from './sheets';

const MERCHANT_RULES: Array<{
  pattern: RegExp;
  flow_type: string;
  category: string;
  irs_tag: string;
}> = [
  { pattern: /continente|pingo doce|lidl|aldi|auchan|mercadona|minipreco/i, flow_type: 'Variable Living', category: 'Groceries', irs_tag: 'Despesas Gerais' },
  { pattern: /vodafone/i, flow_type: 'Fixed Essential', category: 'Vodafone fibra2 Infinity', irs_tag: 'Despesas Gerais' },
  { pattern: /navegante|carris|metro lisboa|cp comboios/i, flow_type: 'Fixed Essential', category: 'Navegante Pass', irs_tag: 'VAT / Exigência' },
  { pattern: /edp|endesa|goldenergy|iberdrola|galp/i, flow_type: 'Fixed Essential', category: 'Electricity & Gas', irs_tag: 'Despesas Gerais' },
  { pattern: /epal|smas|simas/i, flow_type: 'Fixed Essential', category: 'Water & Waste', irs_tag: 'Despesas Gerais' },
  { pattern: /farmacia|cuf|lusiadas|hospital da luz|clinica/i, flow_type: 'Variable Living', category: 'Misc / Buffer', irs_tag: 'Health (Code 651)' },
  { pattern: /uber eats|glovo|restaurante|cafe|pastelaria|bar/i, flow_type: 'Variable Living', category: 'Eating Out & Social', irs_tag: 'VAT / Exigência' },
  { pattern: /spotify|apple\.com|netflix|openai|anthropic|vercel|github/i, flow_type: 'Variable Living', category: 'Subscriptions & Personal', irs_tag: 'Non-Deductible' },
];

export function parseBankStatementCsv(csvText: string, bank: 'ActivoBank' | 'Revolut'): LedgerWriteRow[] {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const results: LedgerWriteRow[] = [];

  for (const row of parsed.data) {
    const rawDate = row['Started Date'] || row['Completed Date'] || row['Data Mov.'] || row['Date'] || '';
    const desc = (row['Description'] || row['Descrição'] || row['Merchant'] || '').trim();
    const rawAmount = row['Amount'] || row['Montante'] || row['Valor'] || '0';

    const normalizedAmount = Number(String(rawAmount).replace(/[^0-9.,-]/g, '').replace(',', '.'));
    if (!rawDate || !desc || !normalizedAmount || Number.isNaN(normalizedAmount)) continue;

    const isoDate = rawDate.slice(0, 10).replace(/\//g, '-');
    const isIncome = normalizedAmount > 0;
    const rule = MERCHANT_RULES.find((r) => r.pattern.test(desc));

    results.push({
      transaction_date: isoDate,
      description: `[${bank}] ${desc}`,
      flow_type: isIncome ? 'Income' : (rule?.flow_type ?? 'Variable Living'),
      category: isIncome ? 'Salary' : (rule?.category ?? 'Misc / Buffer'),
      payment_source: 'Bank Cash',
      amount_eur: Math.abs(normalizedAmount),
      flex_status: 'N/A',
      irs_tag: isIncome ? 'Non-Deductible' : (rule?.irs_tag ?? 'Despesas Gerais'),
    });
  }

  return results;
}
