-- Private registry for one-time student-code claiming.
-- Imported rows contain codes and group mapping only; student names are supplied at sign-up.
create table if not exists public.campus_student_registry (
  student_code text primary key check (student_code ~ '^\d{7}$'),
  display_name text not null default 'طالب',
  department_id text not null,
  group_id text not null,
  claimed_by uuid unique references auth.users(id) on delete set null,
  registered_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.campus_student_registry enable row level security;
revoke all on table public.campus_student_registry from anon, authenticated;
grant all on table public.campus_student_registry to service_role;
