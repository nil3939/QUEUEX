-- QueueX V3 — Row Level Security (RLS), Auth Signup Trigger & Last-Admin Guard

-- Helper: check whether current authenticated user is an active Admin
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'admin'
      AND p.account_status = 'active'
  );
$$;

-- Helper: check whether current user is an active account
CREATE OR REPLACE FUNCTION public.is_active_account()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
  );
$$;

-- Signup trigger: ALWAYS assigns role = 'user' (ignores any client metadata role)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url, account_status)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1), 'QueueX User'),
    NEW.raw_user_meta_data->>'avatar_url',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role, reason)
  VALUES (NEW.id, 'user', 'Automatic registration')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Guard: prevent removing/demoting the last active Admin
CREATE OR REPLACE FUNCTION public.prevent_last_admin_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  remaining_admins INTEGER;
BEGIN
  IF OLD.role = 'admin' AND (TG_OP = 'DELETE' OR NEW.role <> 'admin') THEN
    SELECT COUNT(*) INTO remaining_admins
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.role = 'admin'
      AND p.account_status = 'active'
      AND ur.user_id <> OLD.user_id;

    IF remaining_admins < 1 THEN
      RAISE EXCEPTION 'Cannot remove or demote the last active Admin account.';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_last_admin_removal ON public.user_roles;
CREATE TRIGGER trg_prevent_last_admin_removal
  BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_last_admin_removal();

-- ============================================================================
-- ENABLE RLS ON EVERY APPLICATION TABLE
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_lab_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_lab_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;

-- ---- profiles ----
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_active_admin());

-- Users may update ONLY their own safe fields; account_status changes are blocked for non-admins
CREATE POLICY "profiles_update_own_safe"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id AND public.is_active_account())
  WITH CHECK (
    auth.uid() = id
    AND account_status = (SELECT p.account_status FROM public.profiles p WHERE p.id = auth.uid())
  );

CREATE POLICY "profiles_admin_update"
  ON public.profiles FOR UPDATE
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- ---- user_roles ----
-- Users can read their own role; ONLY active Admins (or service role) can modify roles
CREATE POLICY "user_roles_select_own_or_admin"
  ON public.user_roles FOR SELECT
  USING (auth.uid() = user_id OR public.is_active_admin());

CREATE POLICY "user_roles_admin_write"
  ON public.user_roles FOR ALL
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- ---- simulations ----
CREATE POLICY "simulations_select_owner_member_or_admin"
  ON public.simulations FOR SELECT
  USING (
    public.is_active_admin()
    OR (owner_id = auth.uid() AND public.is_active_account())
    OR (
      shared_lab_session_id IS NOT NULL
      AND public.is_active_account()
      AND EXISTS (
        SELECT 1 FROM public.shared_lab_members m
        WHERE m.session_id = simulations.shared_lab_session_id
          AND m.user_id = auth.uid()
          AND m.removed_at IS NULL
      )
    )
  );

CREATE POLICY "simulations_insert_own"
  ON public.simulations FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());

CREATE POLICY "simulations_update_owner_or_admin"
  ON public.simulations FOR UPDATE
  USING (owner_id = auth.uid() OR public.is_active_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_active_admin());

-- ---- simulation_runs ----
CREATE POLICY "runs_select_owner_or_admin"
  ON public.simulation_runs FOR SELECT
  USING (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "runs_insert_own"
  ON public.simulation_runs FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());

-- ---- simulation_events ----
CREATE POLICY "events_select_authorized"
  ON public.simulation_events FOR SELECT
  USING (
    public.is_active_admin()
    OR EXISTS (
      SELECT 1 FROM public.simulations s
      WHERE s.id = simulation_events.simulation_id
        AND (
          s.owner_id = auth.uid()
          OR (
            s.shared_lab_session_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM public.shared_lab_members m
              WHERE m.session_id = s.shared_lab_session_id
                AND m.user_id = auth.uid()
                AND m.removed_at IS NULL
            )
          )
        )
    )
  );

CREATE POLICY "events_insert_owner"
  ON public.simulation_events FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.simulations s
      WHERE s.id = simulation_events.simulation_id
        AND s.owner_id = auth.uid()
    )
  );

-- ---- simulation_results ----
CREATE POLICY "results_select_owner_or_admin"
  ON public.simulation_results FOR SELECT
  USING (owner_id = auth.uid() OR public.is_active_admin());

CREATE POLICY "results_insert_own"
  ON public.simulation_results FOR INSERT
  WITH CHECK (owner_id = auth.uid() AND public.is_active_account());

-- ---- shared_lab_sessions ----
CREATE POLICY "lab_sessions_select_member_operator_or_admin"
  ON public.shared_lab_sessions FOR SELECT
  USING (
    public.is_active_admin()
    OR operator_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.shared_lab_members m
      WHERE m.session_id = shared_lab_sessions.id
        AND m.user_id = auth.uid()
        AND m.removed_at IS NULL
    )
  );

CREATE POLICY "lab_sessions_insert_operator_or_admin"
  ON public.shared_lab_sessions FOR INSERT
  WITH CHECK (
    operator_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('operator', 'admin')
    )
  );

CREATE POLICY "lab_sessions_update_owner_or_admin"
  ON public.shared_lab_sessions FOR UPDATE
  USING (operator_id = auth.uid() OR public.is_active_admin())
  WITH CHECK (operator_id = auth.uid() OR public.is_active_admin());

-- ---- shared_lab_members ----
CREATE POLICY "lab_members_select_own_host_or_admin"
  ON public.shared_lab_members FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_active_admin()
    OR EXISTS (
      SELECT 1 FROM public.shared_lab_sessions s
      WHERE s.id = shared_lab_members.session_id
        AND s.operator_id = auth.uid()
    )
  );

-- ---- audit_logs ----
-- Append-only: Admins may view all; regular users cannot update/delete audit rows
CREATE POLICY "audit_logs_admin_select"
  ON public.audit_logs FOR SELECT
  USING (public.is_active_admin());

CREATE POLICY "audit_logs_admin_insert"
  ON public.audit_logs FOR INSERT
  WITH CHECK (public.is_active_admin());

-- ---- feedback ----
CREATE POLICY "feedback_admin_select"
  ON public.feedback FOR SELECT
  USING (public.is_active_admin());

CREATE POLICY "feedback_insert_any"
  ON public.feedback FOR INSERT
  WITH CHECK (submitter_id IS NULL OR submitter_id = auth.uid());

-- ---- share_links ----
CREATE POLICY "share_links_owner_manage"
  ON public.share_links FOR ALL
  USING (owner_id = auth.uid() OR public.is_active_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_active_admin());
