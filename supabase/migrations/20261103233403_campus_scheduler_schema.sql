-- Shared schedule storage and campus role profiles.
-- Direct Data API access is denied; requests go through campus-api.
create table if not exists public.campus_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text not null unique,
  campus_role text not null default 'student'
    check (campus_role in ('system_admin','department_head','schedule_coordinator','student')),
  department_id text,
  group_id text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_department_role check (
    campus_role not in ('department_head','schedule_coordinator') or department_id is not null
  ),
  constraint profile_student_group check (campus_role <> 'student' or group_id is not null)
);

create unique index if not exists campus_profiles_one_head_per_department
  on public.campus_profiles(department_id)
  where campus_role='department_head' and active;
create unique index if not exists campus_profiles_one_coordinator_per_department
  on public.campus_profiles(department_id)
  where campus_role='schedule_coordinator' and active;

create table if not exists public.campus_schedule (
  id text primary key check (id='current'),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  version bigint not null default 1
);

create table if not exists public.campus_setup_state (
  id smallint primary key check (id=1),
  initialized boolean not null default false,
  initial_admin_id uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

insert into public.campus_setup_state(id,initialized)
values (1,false)
on conflict (id) do nothing;

alter table public.campus_profiles enable row level security;
alter table public.campus_schedule enable row level security;
alter table public.campus_setup_state enable row level security;

revoke all on public.campus_profiles, public.campus_schedule, public.campus_setup_state
  from anon, authenticated;
grant all on public.campus_profiles, public.campus_schedule, public.campus_setup_state
  to service_role;
