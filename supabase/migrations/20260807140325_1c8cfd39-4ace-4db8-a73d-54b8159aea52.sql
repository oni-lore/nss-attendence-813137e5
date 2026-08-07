-- Prevent duplicate attendance rows and enable upsert
CREATE UNIQUE INDEX IF NOT EXISTS attendance_session_student_key
  ON public.attendance (session_id, student_id);

-- Let admins manage roles (promote a volunteer to faculty)
GRANT INSERT, DELETE ON public.user_roles TO authenticated;

CREATE POLICY user_roles_admin_insert ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY user_roles_admin_delete ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid());
