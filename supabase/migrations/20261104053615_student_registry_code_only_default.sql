-- The registry stores no roster names. Names come from the student's sign-up form.
alter table public.campus_student_registry
  alter column display_name set default 'طالب';
