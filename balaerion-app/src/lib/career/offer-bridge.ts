import 'server-only';
import {
  simulateOfferAgainstFinanceBaseline,
  type FinanceBaselineSnapshot,
  type OfferSimulationInput,
  type OfferSimulationResult,
} from '@/lib/finance/pt-tax';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

/**
 * Loads the live Finance OS baseline from Air-Gapped Private Ops DB (`yearly_parameters`, `phase_config`, `v_bank_reconciliation`),
 * degrading cleanly to 001_init.sql schema defaults when Private Ops DB is unset.
 */
export async function loadFinanceBaselineForOffer(taxYear = 2027): Promise<FinanceBaselineSnapshot> {
  const defaultBaseline: FinanceBaselineSnapshot = {
    source: 'schema_defaults',
    taxYear,
    currentGrossAnnualEur: 60000,
    currentMonthlyNetBankEur: 2752.19,
    currentMonthlyMealCardEur: 230,
    phase2SoloT2MonthlyExpensesEur: 1200 + 87.5 + 22.5 + 48.5 + 40 + 100 + 325 + 200 + 100 + 100, // 2223.50 EUR/mo
    phase1FriendRentMonthlyExpensesEur: 500 + 325 + 200 + 100 + 75, // 1200 EUR/mo
    targetBufferEur: 5000,
    phase2StartDate: '2027-07-01',
    currentLiquidCashEur: 0,
  };

  const db = getPrivateOpsClient();
  if (!db) return defaultBaseline;

  const [ypRes, pcRes, reconRes] = await Promise.all([
    db.from('yearly_parameters').select('*').eq('tax_year', taxYear).maybeSingle(),
    db.from('phase_config').select('*').eq('id', 1).maybeSingle(),
    db.from('v_bank_reconciliation').select('*').maybeSingle(),
  ]);

  const yp = ypRes.data as Record<string, number> | null;
  const pc = pcRes.data as Record<string, unknown> | null;
  const recon = reconRes.data as Record<string, number> | null;

  if (!yp && !pc) return defaultBaseline;

  const soloT2Expenses = yp
    ? Number(yp.solo_t2_rent_monthly ?? 1200) +
      Number(yp.elec_gas_monthly ?? 87.5) +
      Number(yp.water_waste_monthly ?? 22.5) +
      Number(yp.vodafone_monthly ?? 48.5) +
      Number(yp.navegante_monthly ?? 40) +
      Number(yp.cleaning_monthly ?? 100) +
      Number(yp.groceries_monthly ?? 325) +
      Number(yp.eating_out_monthly ?? 200) +
      Number(yp.subs_personal_monthly ?? 100) +
      Number(yp.misc_buffer_monthly ?? 100)
    : defaultBaseline.phase2SoloT2MonthlyExpensesEur;

  const friendRentExpenses = yp
    ? Number(yp.friend_rent_monthly ?? 500) +
      Number(yp.groceries_monthly ?? 325) +
      Number(yp.eating_out_monthly ?? 200) +
      Number(yp.subs_personal_monthly ?? 100) +
      75
    : defaultBaseline.phase1FriendRentMonthlyExpensesEur;

  return {
    source: 'private_ops_db',
    taxYear,
    currentGrossAnnualEur: Number(yp?.gross_annual_salary ?? defaultBaseline.currentGrossAnnualEur),
    currentMonthlyNetBankEur: Number(yp?.monthly_net_bank_cash ?? defaultBaseline.currentMonthlyNetBankEur),
    currentMonthlyMealCardEur: Number(yp?.monthly_meal_card ?? defaultBaseline.currentMonthlyMealCardEur),
    phase2SoloT2MonthlyExpensesEur: Number(soloT2Expenses.toFixed(2)),
    phase1FriendRentMonthlyExpensesEur: Number(friendRentExpenses.toFixed(2)),
    targetBufferEur: Number(pc?.target_buffer_eur ?? defaultBaseline.targetBufferEur),
    phase2StartDate: String(pc?.phase_2_start ?? defaultBaseline.phase2StartDate),
    currentLiquidCashEur: Math.max(0, Number(recon?.actual_bank_cash ?? recon?.expected_bank_cash ?? 0)),
  };
}

/**
 * Pillar 5 -> Pillar 4 Offer-to-Finance Simulator Bridge.
 * Strictly read-only unless `applyToFinanceBaseline: true` is explicitly sent by the Owner.
 */
export async function runOfferToFinanceSimulation(
  input: OfferSimulationInput & { taxYear?: number; applyToFinanceBaseline?: boolean }
): Promise<{
  simulation: OfferSimulationResult;
  baseline: FinanceBaselineSnapshot;
  appliedToFinanceBaseline: boolean;
}> {
  const taxYear = input.taxYear ?? 2027;
  const baseline = await loadFinanceBaselineForOffer(taxYear);
  const simulation = simulateOfferAgainstFinanceBaseline(input, baseline);

  let appliedToFinanceBaseline = false;
  if (input.applyToFinanceBaseline) {
    const db = getPrivateOpsClient();
    if (db) {
      const { error } = await db
        .from('yearly_parameters')
        .upsert(
          {
            tax_year: taxYear,
            gross_annual_salary: simulation.grossAnnualTotalEur,
            monthly_net_bank_cash: simulation.netMonthlyCash12xEur,
            monthly_meal_card: simulation.monthlyMealCardTaxFreeEur,
          },
          { onConflict: 'tax_year' }
        );
      if (!error) {
        appliedToFinanceBaseline = true;
      }
    }
  }

  return { simulation, baseline, appliedToFinanceBaseline };
}
