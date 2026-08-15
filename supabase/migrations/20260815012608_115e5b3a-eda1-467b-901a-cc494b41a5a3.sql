ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_student_id_profiles_fkey
  FOREIGN KEY (student_id) REFERENCES public.profiles(id) ON DELETE CASCADE;