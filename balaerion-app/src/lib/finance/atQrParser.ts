export interface AtQrResult {
  merchant_nif: string;
  transaction_date: string;
  amount_eur: number;
  vat_eur: number;
  atcud: string;
}

/**
 * Parses Portuguese Autoridade Tributaria (AT) invoice QR code payloads.
 */
export function parsePortugueseAtQr(raw: string): AtQrResult | null {
  if (!raw || !raw.includes('A:') || !raw.includes('*O:')) return null;
  const map: Record<string, string> = {};
  for (const part of raw.split('*')) {
    const idx = part.indexOf(':');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }
  const rawDate = map['F'];
  const total = Number(map['O']);
  if (!rawDate || rawDate.length !== 8 || Number.isNaN(total) || total <= 0) return null;

  const isoDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
  return {
    merchant_nif: map['A'] || '',
    transaction_date: isoDate,
    amount_eur: total,
    vat_eur: Number(map['N']) || 0,
    atcud: map['H'] || '',
  };
}
