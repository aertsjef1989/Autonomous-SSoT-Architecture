-- ============================================================================
-- LISBON PERSONAL FINANCE OS v2 - SUPABASE SCHEMA, VIEWS, RLS & RECEIPT VAULT
-- Pattern B: Google Sheets Primary Backbone -> Air-Gapped Private Ops Supabase
-- Target DB: FINANCE_SUPABASE_* ONLY (NEVER Public Portfolio DB)
-- ============================================================================

BEGIN;

create extension if not exists pgcrypto;

-- 1. Global Phase Transition Dates & Targets
create table if not exists public.phase_config (
  id int primary key default 1 check (id = 1),
  phase_1_start date not null default '2027-01-01',
  phase_2_start date not null default '2027-07-01',
  phase_3a_start date not null default '2028-01-01',
  phase_3b_start date not null default '2028-10-01',
  target_buffer_eur numeric(12,2) not null default 5000.00,
  eoy_apple_trio_eur numeric(12,2) not null default 7722.00,
  expected_ppr_return numeric(5,4) not null default 0.0650,
  expected_etf_return numeric(5,4) not null default 0.0750,
  opening_bank_balance_eur numeric(12,2) not null default 0.00,
  updated_at timestamptz not null default now()
);

insert into public.phase_config (id) values (1) on conflict (id) do nothing;

-- 2. Year-by-Year Parameters (2027-2030+)
create table if not exists public.yearly_parameters (
  tax_year int primary key,
  gross_annual_salary numeric(12,2) not null default 60000.00,
  monthly_net_bank_cash numeric(12,2) not null default 2752.19,
  monthly_meal_card numeric(12,2) not null default 230.00,
  friend_rent_monthly numeric(12,2) not null default 500.00,
  solo_t2_rent_monthly numeric(12,2) not null default 1200.00,
  elec_gas_monthly numeric(12,2) not null default 87.50,
  water_waste_monthly numeric(12,2) not null default 22.50,
  vodafone_monthly numeric(12,2) not null default 48.50,
  navegante_monthly numeric(12,2) not null default 40.00,
  cleaning_monthly numeric(12,2) not null default 100.00,
  groceries_monthly numeric(12,2) not null default 325.00,
  eating_out_monthly numeric(12,2) not null default 200.00,
  subs_personal_monthly numeric(12,2) not null default 100.00,
  misc_buffer_monthly numeric(12,2) not null default 100.00,
  phase_1_savings_monthly numeric(12,2) not null default 1250.00,
  phase_2_3_savings_monthly numeric(12,2) not null default 750.00,
  phase_3b_ppr_monthly numeric(12,2) not null default 145.83,
  phase_3b_etf_monthly numeric(12,2) not null default 104.17,
  phase_3b_flexible_goals_monthly numeric(12,2) generated always as
    (greatest(0, phase_2_3_savings_monthly - phase_3b_ppr_monthly - phase_3b_etf_monthly)) stored,
  irs_despesas_gerais_cap numeric(12,2) not null default 250.00,
  irs_rent_cap numeric(12,2) not null default 1000.00,
  irs_vat_cap numeric(12,2) not null default 250.00,
  irs_ppr_cap numeric(12,2) not null default 350.00,
  irs_global_cap numeric(12,2) not null default 1560.00
);

insert into public.yearly_parameters (tax_year)
values (2027), (2028), (2029), (2030)
on conflict (tax_year) do nothing;

-- 3. Canonical Transaction Ledger (Synced from Sheets)
create table if not exists public.fact_ledger (
  id uuid primary key default gen_random_uuid(),
  sheets_row_num int unique,
  transaction_date date not null,
  description text not null default '',
  flow_type text not null,
  category text not null,
  payment_source text not null,
  amount_eur numeric(12,2) not null check (amount_eur >= 0),
  flex_status text not null default 'N/A',
  irs_tag text not null default 'Non-Deductible',
  receipt_path text,
  synced_at timestamptz not null default now()
);

create index if not exists idx_fact_ledger_date on public.fact_ledger (transaction_date desc);
create index if not exists idx_fact_ledger_irs on public.fact_ledger (irs_tag);

-- 4. Monthly Net Worth & Account Snapshots
create table if not exists public.net_worth_snapshots (
  year_month text primary key,
  activobank_eur numeric(12,2) not null default 0,
  revolut_eur numeric(12,2) not null default 0,
  liquid_buffer_eur numeric(12,2) not null default 0,
  meal_card_eur numeric(12,2) not null default 0,
  equity_ppr_eur numeric(12,2) not null default 0,
  core_etf_eur numeric(12,2) not null default 0,
  pending_flexperks_eur numeric(12,2) not null default 0,
  credit_float_eur numeric(12,2) not null default 0,
  synced_at timestamptz not null default now()
);

-- 5. Sync Audit Log & Monthly Digest History
create table if not exists public.sync_audit_log (
  id bigint generated always as identity primary key,
  source text not null,
  rows_synced int not null default 0,
  status text not null,
  error_message text,
  created_at timestamptz not null default now()
);

create table if not exists public.monthly_digest_log (
  id bigint generated always as identity primary key,
  digest_month text not null,
  reconciliation_status text not null,
  variance_eur numeric(12,2) not null,
  pending_flexperks_eur numeric(12,2) not null,
  irs_inside_cap_used_eur numeric(12,2) not null,
  irs_headroom_eur numeric(12,2) not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- COMPUTED SQL VIEWS (SECURITY INVOKER, SINGLE SOURCE OF TRUTH)
-- ============================================================================

create or replace view public.v_bi_fact_ledger
with (security_invoker = true) as
select
  fl.id,
  fl.sheets_row_num,
  fl.transaction_date,
  extract(year from fl.transaction_date)::int as tax_year,
  to_char(fl.transaction_date, 'YYYY-MM') as year_month,
  case
    when fl.transaction_date < pc.phase_2_start then 'Phase 1'
    when fl.transaction_date < pc.phase_3a_start then 'Phase 2'
    when fl.transaction_date < pc.phase_3b_start then 'Phase 3A'
    else 'Phase 3B'
  end as phase,
  fl.description,
  fl.flow_type,
  fl.category,
  fl.payment_source,
  fl.amount_eur,
  case
    when fl.flow_type = 'Income' then fl.amount_eur
    else -fl.amount_eur
  end as signed_amount_eur,
  fl.flex_status,
  fl.irs_tag,
  fl.receipt_path
from public.fact_ledger fl
cross join public.phase_config pc;

create or replace view public.v_bi_dim_budget_plan
with (security_invoker = true) as
with months as (
  select
    yp.tax_year,
    make_date(yp.tax_year, m.month_num, 1) as month_date,
    to_char(make_date(yp.tax_year, m.month_num, 1), 'YYYY-MM') as year_month,
    case
      when make_date(yp.tax_year, m.month_num, 1) < pc.phase_2_start then 'Phase 1'
      when make_date(yp.tax_year, m.month_num, 1) < pc.phase_3a_start then 'Phase 2'
      when make_date(yp.tax_year, m.month_num, 1) < pc.phase_3b_start then 'Phase 3A'
      else 'Phase 3B'
    end as phase,
    yp.*
  from public.yearly_parameters yp
  cross join generate_series(1, 12) as m(month_num)
  cross join public.phase_config pc
)
select year_month, tax_year, phase, 'Income'::text as flow_type, 'Salary'::text as category, monthly_net_bank_cash as budget_eur from months
union all select year_month, tax_year, phase, 'Income', 'Meal Card', monthly_meal_card from months
union all select year_month, tax_year, phase, 'Fixed Essential', 'Rent', case when phase = 'Phase 1' then friend_rent_monthly else solo_t2_rent_monthly end from months
union all select year_month, tax_year, phase, 'Fixed Essential', 'Electricity & Gas', case when phase = 'Phase 1' then 0 else elec_gas_monthly end from months
union all select year_month, tax_year, phase, 'Fixed Essential', 'Water & Waste', case when phase = 'Phase 1' then 0 else water_waste_monthly end from months
union all select year_month, tax_year, phase, 'Fixed Essential', 'Vodafone fibra2 Infinity', case when phase = 'Phase 1' then 0 else vodafone_monthly end from months
union all select year_month, tax_year, phase, 'Fixed Essential', 'Navegante Pass', case when phase = 'Phase 1' then 0 else navegante_monthly end from months
union all select year_month, tax_year, phase, 'Fixed Essential', 'Bi-Weekly Cleaning', case when phase = 'Phase 1' then 0 else cleaning_monthly end from months
union all select year_month, tax_year, phase, 'Variable Living', 'Groceries', groceries_monthly from months
union all select year_month, tax_year, phase, 'Variable Living', 'Eating Out & Social', eating_out_monthly from months
union all select year_month, tax_year, phase, 'Variable Living', 'Subscriptions & Personal', subs_personal_monthly from months
union all select year_month, tax_year, phase, 'Variable Living', 'Misc / Buffer', case when phase = 'Phase 1' then 75.00 else misc_buffer_monthly end from months
union all select year_month, tax_year, phase, 'Savings & Buffer', 'Move-In Fund Savings', case when phase = 'Phase 1' then phase_1_savings_monthly else 0 end from months
union all select year_month, tax_year, phase, 'Savings & Buffer', 'EOY Tech Upgrade Savings', case when phase = 'Phase 2' then phase_2_3_savings_monthly else 0 end from months
union all select year_month, tax_year, phase, 'Savings & Buffer', 'Liquid Cash Buffer', case when phase = 'Phase 3A' then greatest(0, phase_2_3_savings_monthly - phase_3b_ppr_monthly - phase_3b_etf_monthly) else 0 end from months
union all select year_month, tax_year, phase, 'Savings & Buffer', 'Flexible Goals / Sinking Fund', case when phase = 'Phase 3B' then phase_3b_flexible_goals_monthly else 0 end from months
union all select year_month, tax_year, phase, 'High-Yield Investing', 'Equity PPR', case when phase in ('Phase 3A', 'Phase 3B') then phase_3b_ppr_monthly else 0 end from months
union all select year_month, tax_year, phase, 'High-Yield Investing', 'Core ETF', case when phase in ('Phase 3A', 'Phase 3B') then phase_3b_etf_monthly else 0 end from months;

create or replace view public.v_irs_credit_tracker
with (security_invoker = true) as
with spend as (
  select
    tax_year,
    coalesce(sum(amount_eur) filter (where irs_tag = 'Despesas Gerais'), 0) as despesas_spend,
    coalesce(sum(amount_eur) filter (where irs_tag = 'Rent (Code 05)'), 0) as rent_spend,
    coalesce(sum(amount_eur) filter (where irs_tag = 'VAT / Exigencia'), 0)
      + coalesce(sum(amount_eur) filter (where irs_tag = 'VAT / Exigência'), 0) as vat_spend,
    coalesce(sum(amount_eur) filter (where irs_tag = 'PPR (Code 601)'), 0) as ppr_spend,
    coalesce(sum(amount_eur) filter (where irs_tag = 'Health (Code 651)'), 0) as health_spend
  from public.v_bi_fact_ledger
  group by tax_year
)
select
  yp.tax_year,
  least(coalesce(s.despesas_spend, 0) * 0.35, yp.irs_despesas_gerais_cap) as outside_cap_despesas_credit,
  least(coalesce(s.rent_spend, 0) * 0.15, yp.irs_rent_cap) as inside_cap_rent_credit,
  least(coalesce(s.vat_spend, 0) * 0.15, yp.irs_vat_cap) as inside_cap_vat_credit,
  least(coalesce(s.ppr_spend, 0) * 0.20, yp.irs_ppr_cap) as inside_cap_ppr_credit,
  least(coalesce(s.health_spend, 0) * 0.15, 1000.00) as inside_cap_health_credit,
  least(
    least(coalesce(s.rent_spend, 0) * 0.15, yp.irs_rent_cap)
    + least(coalesce(s.vat_spend, 0) * 0.15, yp.irs_vat_cap)
    + least(coalesce(s.ppr_spend, 0) * 0.20, yp.irs_ppr_cap)
    + least(coalesce(s.health_spend, 0) * 0.15, 1000.00),
    yp.irs_global_cap
  ) as inside_cap_total_credit,
  yp.irs_global_cap,
  greatest(0, yp.irs_global_cap - (
    least(coalesce(s.rent_spend, 0) * 0.15, yp.irs_rent_cap)
    + least(coalesce(s.vat_spend, 0) * 0.15, yp.irs_vat_cap)
    + least(coalesce(s.ppr_spend, 0) * 0.20, yp.irs_ppr_cap)
    + least(coalesce(s.health_spend, 0) * 0.15, 1000.00)
  )) as inside_cap_headroom_eur
from public.yearly_parameters yp
left join spend s on s.tax_year = yp.tax_year;

create or replace view public.v_bank_reconciliation
with (security_invoker = true) as
with ledger_cash as (
  select
    coalesce(sum(amount_eur) filter (where flow_type = 'Income' and payment_source = 'Bank Cash'), 0)
    - coalesce(sum(amount_eur) filter (where flow_type <> 'Income' and payment_source = 'Bank Cash'), 0) as net_ledger_cash,
    coalesce(sum(amount_eur) filter (where flex_status = 'Pending Reimbursement'), 0) as pending_flex_float
  from public.fact_ledger
),
latest_nw as (
  select *
  from public.net_worth_snapshots
  order by year_month desc
  limit 1
)
select
  pc.opening_bank_balance_eur,
  lc.net_ledger_cash,
  pc.opening_bank_balance_eur + lc.net_ledger_cash as expected_bank_cash,
  coalesce(nw.activobank_eur + nw.revolut_eur + nw.liquid_buffer_eur, 0) as actual_bank_cash,
  coalesce(nw.activobank_eur + nw.revolut_eur + nw.liquid_buffer_eur, 0) - (pc.opening_bank_balance_eur + lc.net_ledger_cash) as variance_eur,
  case
    when abs(coalesce(nw.activobank_eur + nw.revolut_eur + nw.liquid_buffer_eur, 0) - (pc.opening_bank_balance_eur + lc.net_ledger_cash)) <= 0.50
      then 'RECONCILED'
    else 'CHECK_LEDGER'
  end as status,
  lc.pending_flex_float,
  nw.year_month as latest_snapshot_month
from public.phase_config pc
cross join ledger_cash lc
left join latest_nw nw on true;

-- ============================================================================
-- ZERO-CLIENT-POLICY ROW-LEVEL SECURITY (SERVICE ROLE ONLY)
-- ============================================================================
alter table public.phase_config enable row level security;
alter table public.yearly_parameters enable row level security;
alter table public.fact_ledger enable row level security;
alter table public.net_worth_snapshots enable row level security;
alter table public.sync_audit_log enable row level security;
alter table public.monthly_digest_log enable row level security;

revoke all on table
  public.phase_config,
  public.yearly_parameters,
  public.fact_ledger,
  public.net_worth_snapshots,
  public.sync_audit_log,
  public.monthly_digest_log,
  public.v_bi_fact_ledger,
  public.v_bi_dim_budget_plan,
  public.v_irs_credit_tracker,
  public.v_bank_reconciliation
from public, anon, authenticated;

grant all on table
  public.phase_config,
  public.yearly_parameters,
  public.fact_ledger,
  public.net_worth_snapshots,
  public.sync_audit_log,
  public.monthly_digest_log
to service_role;

grant select on table
  public.v_bi_fact_ledger,
  public.v_bi_dim_budget_plan,
  public.v_irs_credit_tracker,
  public.v_bank_reconciliation
to service_role;

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

COMMIT;
