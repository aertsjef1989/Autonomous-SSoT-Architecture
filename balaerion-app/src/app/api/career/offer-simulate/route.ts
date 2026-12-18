import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { runOfferToFinanceSimulation } from '@/lib/career/offer-bridge';

export const dynamic = 'force-dynamic';

const OfferSimulateSchema = z.object({
  grossAnnualEur: z.number().min(10_000).max(500_000),
  bonusEur: z.number().min(0).max(200_000).optional(),
  mealAllowanceDailyEur: z.number().min(0).max(30).optional(),
  equityAnnualEur: z.number().min(0).max(300_000).optional(),
  workMode: z.enum(['remote_emea', 'lisbon_hybrid', 'lisbon_onsite', 'remote_global']).optional(),
  taxYear: z.number().int().min(2026).max(2035).optional(),
  applyToFinanceBaseline: z.boolean().optional(),
});

/**
 * POST /api/career/offer-simulate (Owner-Only Pillar 5 -> Pillar 4 Bridge):
 * Simulates a job offer against Portugal IRS + 11% TSU + Lisbon/Almada Solo T2 2027 runway baseline.
 * Strictly read-only unless `applyToFinanceBaseline: true` is explicitly submitted by the Owner.
 */
export async function POST(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = OfferSimulateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid offer simulation parameters.' }, { status: 400 });
  }

  const result = await runOfferToFinanceSimulation(parsed.data);
  return NextResponse.json(
    { ok: true, ...result },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
