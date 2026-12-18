import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { parsePortugueseAtQr } from '@/lib/finance/atQrParser';

export const dynamic = 'force-dynamic';

const ExtractedRowSchema = z.object({
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().min(1),
  flow_type: z.enum([
    'Income',
    'Fixed Essential',
    'Variable Living',
    'Savings & Buffer',
    'High-Yield Investing',
    'One-Off / Move-In',
  ]),
  category: z.string().min(1),
  payment_source: z.enum([
    'Bank Cash',
    'Meal Card',
    'FlexPerks Direct',
    '13th/14th Allowance',
    'IRS Refund',
  ]),
  amount_eur: z.number().positive(),
  irs_tag: z.enum([
    'Despesas Gerais',
    'Rent (Code 05)',
    'VAT / Exigência',
    'Health (Code 651)',
    'Education (Code 653)',
    'PPR (Code 601)',
    'Non-Deductible',
  ]),
  confidence: z.number().min(0).max(1).default(0.85),
});

const ExtractionResponseSchema = z.object({
  mode: z.enum(['single', 'multi']),
  rows: z.array(ExtractedRowSchema).min(1),
});

const SYSTEM_PROMPT = `You are a Portuguese personal finance receipt and PDF invoice parser for Lisbon, Portugal.
Extract transaction details from the attached receipt photo, invoice PDF, recibo de renda, or multi-row bank statement PDF.
Return ONLY valid JSON matching the requested schema.
Rules:
- transaction_date must be YYYY-MM-DD (use today's date only if no date is visible).
- amount_eur must be a positive number (gross total paid in EUR).
- Map Portugal IRS tags accurately:
  * Supermarkets, utilities (EDP, EPAL, Vodafone), general retail -> "Despesas Gerais"
  * Registered rental receipts (Recibo de Renda / Portal das Finanças) -> "Rent (Code 05)" and category "Rent"
  * Restaurants, cafes, barbers, gyms, Navegante pass, auto repair, cultural/books -> "VAT / Exigência"
  * Pharmacies, clinics, CUF, Hospital da Luz, dental -> "Health (Code 651)"
  * Courses, tuition, certified training -> "Education (Code 653)"
  * Equity PPR contributions -> "PPR (Code 601)"
  * Foreign subscriptions, transfers, non-NIF items -> "Non-Deductible"
- If the PDF contains a single receipt/invoice, return mode="single" with 1 row.
- If the PDF is a bank statement with multiple transactions, return mode="multi" with all rows.`;

export async function POST(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const qrText = formData.get('qrText');

    // Tier 1 Fast-Path: Portuguese AT QR Code (Deterministic)
    if (typeof qrText === 'string' && qrText.trim()) {
      const qr = parsePortugueseAtQr(qrText.trim());
      if (qr) {
        return NextResponse.json({
          ok: true,
          tier: 'AT_QR_CODE',
          mode: 'single',
          rows: [
            {
              transaction_date: qr.transaction_date,
              description: `AT Fatura NIF ${qr.merchant_nif} (${qr.atcud || 'QR'})`,
              flow_type: 'Variable Living',
              category: 'Groceries',
              payment_source: 'Bank Cash',
              amount_eur: qr.amount_eur,
              irs_tag: 'Despesas Gerais',
              confidence: 1.0,
            },
          ],
        });
      }
    }

    // Tier 2 Multimodal Extraction: Google AI Studio Gemini 3.5 Flash Lite -> 3.5 Flash (Zero Vertex AI)
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'File exceeds 10MB limit' }, { status: 400 });
    }

    const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured.' }, { status: 503 });
    }

    const base64Data = Buffer.from(await file.arrayBuffer()).toString('base64');
    const mimeType = file.type || 'application/pdf';
    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
    let lastStatus = 502;

    for (const model of candidateModels) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [
                { text: 'Extract the financial transaction(s) from this document into JSON.' },
                { inlineData: { mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(25_000),
      });

      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const parsed = ExtractionResponseSchema.parse(JSON.parse(rawText));
      return NextResponse.json({
        ok: true,
        tier: model.toUpperCase(),
        ...parsed,
      });
    }

    return NextResponse.json({ error: `Receipt extraction failed (HTTP ${lastStatus}).` }, { status: 502 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Extraction failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
