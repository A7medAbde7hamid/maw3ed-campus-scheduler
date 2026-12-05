-- The college roster for second-year AI (15 sections) is the source of truth for who may
-- register. Each registry row already maps a code to its department and section group; it
-- now also carries the student's official name and the roster's own status column.
--
-- Applied to the live project through the management API when the roster was imported;
-- this file keeps the schema in the repository. Roster rows themselves are data and are
-- deliberately not stored here: the repository is public.

alter table public.campus_student_registry
  add column if not exists roster_status text;

-- Codes that were imported before the roster arrived and are not on it are moved here
-- rather than deleted, so an import can be inspected or rolled back.
create table if not exists public.campus_student_registry_retired (
  student_code text primary key,
  department_id text not null,
  group_id text not null,
  display_name text,
  claimed_by uuid,
  registered_at timestamptz,
  created_at timestamptz,
  retired_at timestamptz not null default now(),
  reason text
);

alter table public.campus_student_registry_retired enable row level security;
revoke all on table public.campus_student_registry_retired from anon, authenticated;
grant all on table public.campus_student_registry_retired to service_role;

comment on column public.campus_student_registry.display_name is
  'Official name from the college roster. The placeholder طالب means the row was imported without a name and the student''s typed name is used instead.';
comment on column public.campus_student_registry.roster_status is
  'Roster status column as printed by the college: منقول or باقي للأعادة.';
