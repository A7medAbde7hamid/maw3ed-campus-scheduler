-- Schedule version history (remediation brief DATA-01).
--
-- One row per successful replacement of campus_schedule: the snapshot that was
-- replaced, who replaced it, and which versions were involved. The edge function
-- writes it, prunes it to the latest 30 rows, and reads it for restore.
--
-- Not applied to production yet: this file is the prepared migration.

create table if not exists public.campus_schedule_history (
  id uuid primary key default gen_random_uuid(),
  -- the version that was replaced, and the version that replaced it
  version integer not null,
  new_version integer not null,
  -- what the schedule looked like before the change
  snapshot jsonb not null,
  -- how many sessions the snapshot held, so a list can be shown without loading snapshots
  session_count integer not null default 0,
  -- schedule-save, schedule-restore, schedule-import, ...
  action text not null default 'schedule-save',
  actor uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists campus_schedule_history_created_at_idx
  on public.campus_schedule_history (created_at desc);

-- History is readable and writable only by the service role (the edge function),
-- which does its own role checks. No policies on purpose: the anon and
-- authenticated roles must never reach another department's schedule.
alter table public.campus_schedule_history enable row level security;

comment on table public.campus_schedule_history is
  'Snapshot of campus_schedule before each successful replacement. Retention: the edge function keeps the newest 30 rows.';
