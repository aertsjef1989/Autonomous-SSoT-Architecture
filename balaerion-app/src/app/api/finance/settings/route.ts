import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const PhaseConfigSchema = z.object({
  type: z.literal('phase_config'),
  phase_1_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phase_2_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phase_3a_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phase_3b_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  target_buffer_eur: z.number().nonnegative(),
  eoy_apple_trio_eur: z.number().nonnegative(),
  opening_bank_balance_eur: z.number(),
});

const YearlyParamSchema = z.object({
  type: z.literal('yearly_parameters'),
  tax_year: z.number().int().min(2026).max(2050),
  gross_annual_salary: z.number().positive(),
  monthly_net_bank_cash: z.number().positive(),
  monthly_meal_card: z.number().nonnegative(),
  solo_t2_rent_monthly: z.number().nonnegative(),
  phase_2_3_savings_monthly: z.number().nonnegative(),
  phase_3b_ppr_monthly: z.number().nonnegative(),
  phase_3b_etf_monthly: z.number().nonnegative(),
});

const NetWorthSchema = z.object({
  type: z.literal('net_worth_snapshot'),
  year_month: z.string().regex(/^\d{4}-\d{2}$/),
  activobank_eur: z.number(),
  revolut_eur: z.number(),
  liquid_buffer_eur: z.number(),
  meal_card_eur: z.number(),
  equity_ppr_eur: z.number(),
  core_etf_eur: z.number(),
  pending_flexperks_eur: z.number(),
  credit_float_eur: z.number(),
});

export async function POST(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  try {
    const body = await req.json();

    if (body.type === 'phase_config') {
      const parsed = PhaseConfigSchema.parse(body);
      const { type: _t, ...data } = parsed;
      void _t;
      const { error } = await supabase
        .from('phase_config')
        .update({ ...data, updated_at: new Date().toISOString() })
        .eq('id', 1);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'yearly_parameters') {
      const parsed = YearlyParamSchema.parse(body);
      const { type: _t, ...data } = parsed;
      void _t;
      const { error } = await supabase
        .from('yearly_parameters')
        .upsert(data, { onConflict: 'tax_year' });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'net_worth_snapshot') {
      const parsed = NetWorthSchema.parse(body);
      const { type: _t, ...data } = parsed;
      void _t;
      const { error } = await supabase
        .from('net_worth_snapshots')
        .upsert({ ...data, synced_at: new Date().toISOString() }, { onConflict: 'year_month' });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Invalid settings payload type' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Update failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
