/**
 * Reusable Portugal Mainland IRS + 11% TSU + Lisbon/Almada 2027 2BR Relocation Runway Engine.
 * Used by Pillar 4 Finance OS and Pillar 5 Offer-to-Finance Simulator Bridge.
 * Baseline expenses are read dynamically from Private Ops DB `yearly_parameters` and `phase_config`
 * (falling back cleanly to the 001_init.sql schema defaults when DB is unset).
 */

export interface FinanceBaselineSnapshot {
  source: 'private_ops_db' | 'schema_defaults';
  taxYear: number;
  currentGrossAnnualEur: number;
  currentMonthlyNetBankEur: number;
  currentMonthlyMealCardEur: number;
  phase2SoloT2MonthlyExpensesEur: number;
  phase1FriendRentMonthlyExpensesEur: number;
  targetBufferEur: number;
  phase2StartDate: string;
  currentLiquidCashEur: number;
}

export interface OfferSimulationInput {
  grossAnnualEur: number;
  bonusEur?: number;
  mealAllowanceDailyEur?: number;
  equityAnnualEur?: number;
  workMode?: 'remote_emea' | 'lisbon_hybrid' | 'lisbon_onsite' | 'remote_global';
}

export interface OfferSimulationResult {
  baselineSource: 'private_ops_db' | 'schema_defaults';
  grossAnnualTotalEur: number;
  employeeTsuAnnualEur: number;
  estimatedIrsAnnualEur: number;
  effectiveTaxAndTsuRatePct: number;
  netMonthlyCash14xEur: number;
  netMonthlyCash12xEur: number;
  monthlyMealCardTaxFreeEur: number;
  totalMonthlyNetEquivalent12xEur: number;
  monthlyExpenseBaselineSoloT2Eur: number;
  projectedMonthlySavingsSoloT2Eur: number;
  savingsDeltaVsBaselineMonthlyEur: number;
  relocation2027TargetBufferEur: number;
  monthsTo2027Buffer: number | null;
  runwayVerdict: string;
}

// Portugal Mainland progressive IRS brackets (standard single-filer annual taxable income brackets, EUR)
const PT_IRS_BRACKETS: Array<{ upTo: number; rate: number; parcel: number }> = [
  { upTo: 8059, rate: 0.13, parcel: 0 },
  { upTo: 12160, rate: 0.165, parcel: 282.07 },
  { upTo: 17233, rate: 0.22, parcel: 950.87 },
  { upTo: 22306, rate: 0.25, parcel: 1467.86 },
  { upTo: 28400, rate: 0.32, parcel: 3029.28 },
  { upTo: 41629, rate: 0.355, parcel: 4023.28 },
  { upTo: 44987, rate: 0.435, parcel: 7353.6 },
  { upTo: 83696, rate: 0.45, parcel: 8028.41 },
  { upTo: Infinity, rate: 0.48, parcel: 10539.29 },
];

const PT_TSU_EMPLOYEE_RATE = 0.11;
const PT_SPECIFIC_DEDUCTION_MIN = 4462.15;
const PT_MEAL_CARD_TAX_FREE_DAILY_CAP = 10.2;
const WORKING_DAYS_PER_MONTH = 22;
const MEAL_MONTHS_PER_YEAR = 11;

export function calculatePortugalNetIncome(input: OfferSimulationInput): {
  grossAnnualTotalEur: number;
  employeeTsuAnnualEur: number;
  estimatedIrsAnnualEur: number;
  netAnnualCashEur: number;
  monthlyMealCardTaxFreeEur: number;
} {
  const baseGross = Math.max(0, input.grossAnnualEur);
  const bonus = Math.max(0, input.bonusEur ?? 0);
  const equity = Math.max(0, input.equityAnnualEur ?? 0);
  const dailyMeal = Math.max(0, input.mealAllowanceDailyEur ?? 9.6);

  const taxFreeDailyMeal = Math.min(dailyMeal, PT_MEAL_CARD_TAX_FREE_DAILY_CAP);
  const taxableDailyMealExcess = Math.max(0, dailyMeal - PT_MEAL_CARD_TAX_FREE_DAILY_CAP);
  const annualTaxableMealExcess = taxableDailyMealExcess * WORKING_DAYS_PER_MONTH * MEAL_MONTHS_PER_YEAR;
  const monthlyMealCardTaxFreeEur = Number(((taxFreeDailyMeal * WORKING_DAYS_PER_MONTH * MEAL_MONTHS_PER_YEAR) / 12).toFixed(2));

  const grossTaxableCash = baseGross + bonus + equity + annualTaxableMealExcess;
  const employeeTsuAnnualEur = Number((grossTaxableCash * PT_TSU_EMPLOYEE_RATE).toFixed(2));
  const specificDeduction = Math.max(PT_SPECIFIC_DEDUCTION_MIN, employeeTsuAnnualEur);
  const taxableIncome = Math.max(0, grossTaxableCash - specificDeduction);

  const bracket = PT_IRS_BRACKETS.find((b) => taxableIncome <= b.upTo) ?? PT_IRS_BRACKETS[PT_IRS_BRACKETS.length - 1];
  const rawIrs = Math.max(0, taxableIncome * bracket.rate - bracket.parcel);
  // Apply conservative Despesas Gerais floor (250 EUR)
  const estimatedIrsAnnualEur = Number(Math.max(0, rawIrs - 250).toFixed(2));
  const netAnnualCashEur = Number(Math.max(0, grossTaxableCash - employeeTsuAnnualEur - estimatedIrsAnnualEur).toFixed(2));

  return {
    grossAnnualTotalEur: Number((baseGross + bonus + equity).toFixed(2)),
    employeeTsuAnnualEur,
    estimatedIrsAnnualEur,
    netAnnualCashEur,
    monthlyMealCardTaxFreeEur,
  };
}

export function simulateOfferAgainstFinanceBaseline(
  offer: OfferSimulationInput,
  baseline: FinanceBaselineSnapshot
): OfferSimulationResult {
  const tax = calculatePortugalNetIncome(offer);
  const netMonthlyCash14xEur = Number((tax.netAnnualCashEur / 14).toFixed(2));
  const netMonthlyCash12xEur = Number((tax.netAnnualCashEur / 12).toFixed(2));
  const totalMonthlyNetEquivalent12xEur = Number((netMonthlyCash12xEur + tax.monthlyMealCardTaxFreeEur).toFixed(2));

  // Add commute adjustment if fully onsite vs remote
  const commuteDelta = offer.workMode === 'lisbon_onsite' ? 40 : 0;
  const monthlyExpenseBaselineSoloT2Eur = Number((baseline.phase2SoloT2MonthlyExpensesEur + commuteDelta).toFixed(2));

  const projectedMonthlySavingsSoloT2Eur = Number(
    (totalMonthlyNetEquivalent12xEur - monthlyExpenseBaselineSoloT2Eur).toFixed(2)
  );
  const baselineMonthlyTotalNet = baseline.currentMonthlyNetBankEur + baseline.currentMonthlyMealCardEur;
  const baselineSavings = baselineMonthlyTotalNet - baseline.phase2SoloT2MonthlyExpensesEur;
  const savingsDeltaVsBaselineMonthlyEur = Number((projectedMonthlySavingsSoloT2Eur - baselineSavings).toFixed(2));

  const remainingBufferNeeded = Math.max(0, baseline.targetBufferEur - baseline.currentLiquidCashEur);
  const monthsTo2027Buffer =
    projectedMonthlySavingsSoloT2Eur > 0
      ? Number((remainingBufferNeeded / projectedMonthlySavingsSoloT2Eur).toFixed(1))
      : null;

  const effectiveTaxAndTsuRatePct =
    tax.grossAnnualTotalEur > 0
      ? Number((((tax.employeeTsuAnnualEur + tax.estimatedIrsAnnualEur) / tax.grossAnnualTotalEur) * 100).toFixed(1))
      : 0;

  let runwayVerdict = 'Deficit under Solo T2 Lisbon/Almada expenses - negotiate base or remote allowance.';
  if (projectedMonthlySavingsSoloT2Eur >= 750) {
    runwayVerdict = `Strong surplus (+${projectedMonthlySavingsSoloT2Eur.toFixed(0)} EUR/mo) - clears July/Aug 2027 2BR Lisbon/Almada move-in & Phase 3B investing targets.`;
  } else if (projectedMonthlySavingsSoloT2Eur >= 300) {
    runwayVerdict = `Workable surplus (+${projectedMonthlySavingsSoloT2Eur.toFixed(0)} EUR/mo) - covers Solo T2 Lisbon/Almada rent; slower Phase 3A buffer build.`;
  } else if (projectedMonthlySavingsSoloT2Eur > 0) {
    runwayVerdict = `Tight margin (+${projectedMonthlySavingsSoloT2Eur.toFixed(0)} EUR/mo) - covers Solo T2 living costs with thin emergency buffer.`;
  }

  return {
    baselineSource: baseline.source,
    grossAnnualTotalEur: tax.grossAnnualTotalEur,
    employeeTsuAnnualEur: tax.employeeTsuAnnualEur,
    estimatedIrsAnnualEur: tax.estimatedIrsAnnualEur,
    effectiveTaxAndTsuRatePct,
    netMonthlyCash14xEur,
    netMonthlyCash12xEur,
    monthlyMealCardTaxFreeEur: tax.monthlyMealCardTaxFreeEur,
    totalMonthlyNetEquivalent12xEur,
    monthlyExpenseBaselineSoloT2Eur,
    projectedMonthlySavingsSoloT2Eur,
    savingsDeltaVsBaselineMonthlyEur,
    relocation2027TargetBufferEur: baseline.targetBufferEur,
    monthsTo2027Buffer,
    runwayVerdict,
  };
}
