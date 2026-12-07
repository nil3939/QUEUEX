-- QueueX V3.1 — Backward-Compatible ASPS v3 Upgrade Migration
-- Preserves all existing tables, rows, and ASPS v2 baseline policies.

-- 1. Extend policy CHECK constraint on simulation_runs to allow ASPS_V3
DO $$
DECLARE
  c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.simulation_runs'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%ASPS%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.simulation_runs DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE public.simulation_runs
  ADD CONSTRAINT simulation_runs_policy_check
  CHECK (policy IN ('FCFS', 'SJF', 'RR', 'PRIORITY', 'ASPS', 'ASPS_V3'));

-- 2. Extend policy CHECK constraint on simulation_results to allow ASPS_V3
DO $$
DECLARE
  c_name TEXT;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.simulation_results'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%ASPS%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.simulation_results DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE public.simulation_results
  ADD CONSTRAINT simulation_results_policy_check
  CHECK (policy IN ('FCFS', 'SJF', 'RR', 'PRIORITY', 'ASPS', 'ASPS_V3'));

-- 3. Update default allowed_policies on shared_lab_sessions for new sessions
ALTER TABLE public.shared_lab_sessions
  ALTER COLUMN allowed_policies
  SET DEFAULT ARRAY['FCFS','SJF','RR','PRIORITY','ASPS','ASPS_V3'];

-- 4. Optional table for persisting reproducible ASPS v3 benchmark & ablation reports
CREATE TABLE IF NOT EXISTS public.benchmark_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  report_kind TEXT NOT NULL CHECK (report_kind IN ('benchmark', 'ablation')),
  workload TEXT NOT NULL,
  seeds INTEGER[] NOT NULL,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.benchmark_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "benchmark_reports_select_own_or_admin"
  ON public.benchmark_reports FOR SELECT
  USING (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "benchmark_reports_insert_own"
  ON public.benchmark_reports FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());
