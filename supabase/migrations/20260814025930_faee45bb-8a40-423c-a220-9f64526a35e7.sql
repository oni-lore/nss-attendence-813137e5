
-- 1. Sessions: remove blanket read access
DROP POLICY IF EXISTS sessions_select_all ON public.sessions;
CREATE POLICY sessions_select_staff ON public.sessions
  FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));

-- Students may see sessions they attended (no coordinates needed by UI, but keeps history joins working)
CREATE POLICY sessions_select_attended ON public.sessions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.attendance a
    WHERE a.session_id = sessions.id AND a.student_id = auth.uid()
  ));

-- 2. Events: staff only for direct table reads
DROP POLICY IF EXISTS events_select_all ON public.events;
CREATE POLICY events_select_staff ON public.events
  FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));

CREATE POLICY events_select_attended ON public.events
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sessions s
    JOIN public.attendance a ON a.session_id = s.id
    WHERE s.event_id = events.id AND a.student_id = auth.uid()
  ));

-- 3. Safe view for students: open session details without GPS or beacon
CREATE OR REPLACE VIEW public.open_sessions
WITH (security_barrier = true) AS
SELECT s.id,
       s.started_at,
       s.radius_m,
       s.require_location,
       e.title AS event_title,
       e.event_type,
       e.hours_credit
FROM public.sessions s
JOIN public.events e ON e.id = s.event_id
WHERE s.closed_at IS NULL;

REVOKE ALL ON public.open_sessions FROM PUBLIC, anon;
GRANT SELECT ON public.open_sessions TO authenticated;
GRANT ALL ON public.open_sessions TO service_role;

-- 4. session_secrets: explicit deny for client roles; only service role may touch it
REVOKE ALL ON public.session_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.session_secrets TO service_role;
COMMENT ON TABLE public.session_secrets IS 'Server-only: rotating code secrets. No RLS policies by design; accessed exclusively with the service role from server functions.';

-- 5. Role-check helper functions: not callable by anonymous visitors
REVOKE ALL ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated, service_role;
