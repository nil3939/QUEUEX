-- QueueX V3 — Initial PostgreSQL Schema for Supabase
-- Run via Supabase CLI (`supabase db push`) or Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (never store passwords or auth secrets here)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'pending')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Trusted server-controlled platform roles (user | operator | admin)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'operator', 'admin')),
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT
);

-- 3. Shared Lab Sessions (Operator-managed)
CREATE TABLE IF NOT EXISTS public.shared_lab_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('scheduled', 'active', 'paused', 'ended', 'expired')),
  join_code_hash TEXT NOT NULL,
  code_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_policies TEXT[] NOT NULL DEFAULT ARRAY['FCFS','SJF','RR','PRIORITY','ASPS'],
  allow_guest_observers BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lab_sessions_operator ON public.shared_lab_sessions(operator_id);
CREATE INDEX IF NOT EXISTS idx_lab_sessions_status ON public.shared_lab_sessions(status);

-- 4. Shared Lab Members
CREATE TABLE IF NOT EXISTS public.shared_lab_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.shared_lab_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  membership_role TEXT NOT NULL DEFAULT 'participant'
    CHECK (membership_role IN ('host', 'participant', 'observer')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lab_members_active_unique
  ON public.shared_lab_members(session_id, user_id)
  WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_lab_members_user ON public.shared_lab_members(user_id);

-- 5. Simulations (account-owned or attached to a shared lab session)
CREATE TABLE IF NOT EXISTS public.simulations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_lab_session_id UUID REFERENCES public.shared_lab_sessions(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'Personal Simulation',
  mode TEXT NOT NULL DEFAULT 'replay' CHECK (mode IN ('replay', 'live')),
  status TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'running', 'paused', 'completed', 'failed', 'cancelled')),
  seed INTEGER NOT NULL DEFAULT 42,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_simulations_owner ON public.simulations(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_simulations_lab ON public.simulations(shared_lab_session_id);

-- 6. Simulation Runs
CREATE TABLE IF NOT EXISTS public.simulation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simulation_id UUID NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  policy TEXT NOT NULL CHECK (policy IN ('FCFS', 'SJF', 'RR', 'PRIORITY', 'ASPS')),
  mode TEXT NOT NULL CHECK (mode IN ('replay', 'live')),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('idle', 'running', 'paused', 'completed', 'failed', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  final_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_seq INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_runs_simulation ON public.simulation_runs(simulation_id);
CREATE INDEX IF NOT EXISTS idx_runs_owner ON public.simulation_runs(owner_id, started_at DESC);

-- 7. Simulation Events (monotonic seq per run, unique constraint prevents duplicates)
CREATE TABLE IF NOT EXISTS public.simulation_events (
  id BIGSERIAL PRIMARY KEY,
  run_id UUID NOT NULL,
  simulation_id UUID NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  tick INTEGER NOT NULL,
  kind TEXT NOT NULL,
  packet_id TEXT,
  worker_id TEXT,
  message TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_run_seq UNIQUE (run_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_events_sim_seq ON public.simulation_events(simulation_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_events_run_seq ON public.simulation_events(run_id, seq ASC);

-- 8. Simulation Results (measured values only)
CREATE TABLE IF NOT EXISTS public.simulation_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id TEXT NOT NULL,
  simulation_id UUID NOT NULL REFERENCES public.simulations(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  policy TEXT NOT NULL CHECK (policy IN ('FCFS', 'SJF', 'RR', 'PRIORITY', 'ASPS')),
  completed INTEGER NOT NULL DEFAULT 0,
  avg_wait DOUBLE PRECISION NOT NULL DEFAULT 0,
  deadline_miss INTEGER NOT NULL DEFAULT 0,
  dropped INTEGER NOT NULL DEFAULT 0,
  combined_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_results_owner ON public.simulation_results(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_results_sim ON public.simulation_results(simulation_id);

-- 9. Audit Logs (append-only for platform accountability)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON public.audit_logs(actor_id);

-- 10. Contact / Feedback
CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submitter_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'reviewed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Optional Read-Only Result Share Links
CREATE TABLE IF NOT EXISTS public.share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  result_id UUID NOT NULL REFERENCES public.simulation_results(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
