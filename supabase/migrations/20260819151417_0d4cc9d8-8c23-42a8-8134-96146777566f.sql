ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS chunk_radius_m integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS movement_threshold_m integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS location_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS min_snr_db double precision NOT NULL DEFAULT 9,
  ADD COLUMN IF NOT EXISTS beacon_marks integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS beacon_rotate_every integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS beacon_rotated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS snr_db double precision,
  ADD COLUMN IF NOT EXISTS flagged boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.device_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_hash text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id),
  UNIQUE (device_hash)
);

GRANT SELECT ON public.device_bindings TO authenticated;
GRANT ALL ON public.device_bindings TO service_role;
ALTER TABLE public.device_bindings ENABLE ROW LEVEL SECURITY;

CREATE POLICY device_bindings_select_own ON public.device_bindings
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY device_bindings_select_staff ON public.device_bindings
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY device_bindings_admin_delete ON public.device_bindings
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.attendance_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conflicting_student_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  device_hash text NOT NULL,
  reason text NOT NULL,
  details text,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.attendance_flags TO authenticated;
GRANT ALL ON public.attendance_flags TO service_role;
ALTER TABLE public.attendance_flags ENABLE ROW LEVEL SECURITY;

CREATE POLICY attendance_flags_select_staff ON public.attendance_flags
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY attendance_flags_admin_update ON public.attendance_flags
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY attendance_flags_admin_delete ON public.attendance_flags
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX IF NOT EXISTS attendance_flags_session_idx ON public.attendance_flags (session_id, created_at DESC);

CREATE TRIGGER device_bindings_updated_at BEFORE UPDATE ON public.device_bindings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER attendance_flags_updated_at BEFORE UPDATE ON public.attendance_flags
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.consume_beacon(_session_id uuid, _beacon text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur RECORD;
  next_beacon text;
BEGIN
  SELECT beacon, beacon_marks, beacon_rotate_every INTO cur
  FROM public.sessions WHERE id = _session_id FOR UPDATE;

  IF cur IS NULL OR cur.beacon <> _beacon THEN
    RETURN NULL;
  END IF;

  IF cur.beacon_marks + 1 >= cur.beacon_rotate_every THEN
    SELECT b INTO next_beacon FROM (
      SELECT lpad(g::text, 2, '0') AS b FROM generate_series(0, 99) g
    ) c
    WHERE c.b <> cur.beacon
      AND c.b NOT IN (SELECT s.beacon FROM public.sessions s WHERE s.closed_at IS NULL AND s.id <> _session_id)
    ORDER BY random() LIMIT 1;

    UPDATE public.sessions
      SET beacon = COALESCE(next_beacon, cur.beacon),
          beacon_marks = 0,
          beacon_rotated_at = now()
      WHERE id = _session_id;
  ELSE
    UPDATE public.sessions SET beacon_marks = cur.beacon_marks + 1 WHERE id = _session_id;
  END IF;

  RETURN cur.beacon;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_beacon(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_beacon(uuid, text) TO service_role;