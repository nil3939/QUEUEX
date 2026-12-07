-- QueueX V3.2 — Additive Migration for Six Advanced Features
-- Strictly additive: preserves all existing tables, columns, policies, and user records.

-- 1. Structured Scheduler Decision Explanations
CREATE TABLE IF NOT EXISTS public.scheduler_decisions (
  id BIGSERIAL PRIMARY KEY,
  run_id UUID NOT NULL,
  simulation_id UUID NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tick INTEGER NOT NULL,
  worker_id TEXT NOT NULL,
  policy TEXT NOT NULL,
  selected_packet_id TEXT NOT NULL,
  final_score DOUBLE PRECISION,
  reason TEXT NOT NULL,
  tie_break_applied BOOLEAN NOT NULL DEFAULT FALSE,
  tie_break_explanation TEXT,
  candidates JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_decisions_sim_tick ON public.scheduler_decisions(simulation_id, tick DESC);
CREATE INDEX IF NOT EXISTS idx_decisions_run_tick ON public.scheduler_decisions(run_id, tick ASC);

-- 2. PDF / CSV Report Export Metadata
CREATE TABLE IF NOT EXISTS public.report_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simulation_id UUID NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('pdf', 'csv')),
  title TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_owner ON public.report_exports(owner_id, created_at DESC);

-- 3. Ready-Made OS Experiment Templates (versioned)
CREATE TABLE IF NOT EXISTS public.experiment_templates (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL DEFAULT '1.0.0',
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  os_concept TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
  learning_objective TEXT NOT NULL,
  expected_observation TEXT NOT NULL,
  instructions TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Benchmark Leaderboard Entries (private by default, opt-in anonymized public)
CREATE TABLE IF NOT EXISTS public.leaderboard_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  simulation_id UUID NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL,
  benchmark_version TEXT NOT NULL DEFAULT 'v3.2',
  policy TEXT NOT NULL CHECK (policy IN ('FCFS', 'SJF', 'RR', 'PRIORITY', 'ASPS', 'ASPS_V3')),
  workload_type TEXT NOT NULL,
  packet_count INTEGER NOT NULL,
  worker_count INTEGER NOT NULL,
  buffer_capacity INTEGER NOT NULL,
  seed INTEGER NOT NULL,
  avg_wait DOUBLE PRECISION NOT NULL,
  avg_turnaround DOUBLE PRECISION NOT NULL,
  throughput DOUBLE PRECISION NOT NULL,
  drop_rate DOUBLE PRECISION NOT NULL,
  deadline_miss_rate DOUBLE PRECISION NOT NULL,
  jains_fairness DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  worker_utilization DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  combined_score DOUBLE PRECISION NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  moderated_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  anonymous_label TEXT NOT NULL DEFAULT 'Anonymous Student',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_leaderboard_run_policy UNIQUE (simulation_id, run_id, policy)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_public ON public.leaderboard_entries(is_public, workload_type, combined_score ASC);
CREATE INDEX IF NOT EXISTS idx_leaderboard_owner ON public.leaderboard_entries(owner_id, created_at DESC);

-- 5. Algorithm Recommendation Run Metadata
CREATE TABLE IF NOT EXISTS public.recommendation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  simulation_id UUID REFERENCES public.simulations(id) ON DELETE SET NULL,
  objective TEXT NOT NULL,
  seed INTEGER NOT NULL,
  recommended_policy TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  results JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.scheduler_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiment_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboard_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "decisions_select_owner_or_admin"
  ON public.scheduler_decisions FOR SELECT
  USING (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "decisions_insert_owner"
  ON public.scheduler_decisions FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());

CREATE POLICY "reports_select_owner_or_admin"
  ON public.report_exports FOR SELECT
  USING (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "reports_insert_owner"
  ON public.report_exports FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());

CREATE POLICY "templates_select_all"
  ON public.experiment_templates FOR SELECT
  USING (TRUE);

CREATE POLICY "leaderboard_select_own_public_or_admin"
  ON public.leaderboard_entries FOR SELECT
  USING (
    owner_id = auth.uid()
    OR public.is_active_admin()
    OR (is_public = TRUE AND moderated_hidden = FALSE)
  );

CREATE POLICY "leaderboard_insert_owner"
  ON public.leaderboard_entries FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());

CREATE POLICY "leaderboard_update_owner_or_admin"
  ON public.leaderboard_entries FOR UPDATE
  USING (owner_id = auth.uid() OR public.is_active_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "recommendation_runs_select_owner_or_admin"
  ON public.recommendation_runs FOR SELECT
  USING (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "recommendation_runs_insert_owner"
  ON public.recommendation_runs FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());
