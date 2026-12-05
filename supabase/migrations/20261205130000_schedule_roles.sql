-- Two new roles in the schedule chain (owner decision, 2026-12-05):
--   schedule_creator    منشئ الجدول        builds the timetable for the years he is given, inside one department
--   department_officer  مسؤول جداول القسم  reviews everything his department's creators produce
-- A creator's scope is department_id plus schedule_years; a department officer covers
-- the whole department. Neither role is caught by the one-head / one-coordinator unique
-- indexes, so a department may have several creators and more than one officer.
--
-- No data changes: the eight existing profiles keep their roles and get a null
-- schedule_years. Reversing it is dropping the column and restoring the old check.

alter table public.campus_profiles drop constraint if exists campus_profiles_campus_role_check;
alter table public.campus_profiles add constraint campus_profiles_campus_role_check
  check (campus_role in ('system_admin','department_head','schedule_coordinator','schedule_creator','department_officer','student'));

alter table public.campus_profiles add column if not exists schedule_years smallint[];

-- Every role that works on a department needs a department.
alter table public.campus_profiles drop constraint if exists profile_department_role;
alter table public.campus_profiles add constraint profile_department_role check (
  campus_role not in ('department_head','schedule_coordinator','schedule_creator','department_officer')
  or department_id is not null
);

-- A creator must say which years he builds: one to four, each from 1..4.
-- A CHECK cannot hold a subquery, so "no duplicates" is enforced by
-- normalizeYears() in the edge function before the row is written.
alter table public.campus_profiles drop constraint if exists profile_creator_years;
alter table public.campus_profiles add constraint profile_creator_years check (
  campus_role <> 'schedule_creator'
  or (
    schedule_years is not null
    and array_length(schedule_years, 1) between 1 and 4
    and schedule_years <@ array[1,2,3,4]::smallint[]
  )
);

-- Only a creator carries years; any other role leaves the column empty.
alter table public.campus_profiles drop constraint if exists profile_years_only_creator;
alter table public.campus_profiles add constraint profile_years_only_creator check (
  campus_role = 'schedule_creator' or schedule_years is null
);
