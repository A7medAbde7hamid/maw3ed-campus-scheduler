import json

p = 'supabase/migrations/20261205130000_schedule_roles.sql'
s = open(p, encoding='utf-8').read()
old = """-- A creator must say which years he builds: one to four, from 1..4, no duplicates.
alter table public.campus_profiles drop constraint if exists profile_creator_years;
alter table public.campus_profiles add constraint profile_creator_years check (
  campus_role <> 'schedule_creator'
  or (
    schedule_years is not null
    and array_length(schedule_years, 1) between 1 and 4
    and schedule_years <@ array[1,2,3,4]::smallint[]
    and array_length(schedule_years, 1) = (select count(distinct year) from unnest(schedule_years) as year)
  )
);"""
new = """-- A creator must say which years he builds: one to four, each from 1..4.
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
);"""
if old in s:
    s = s.replace(old, new, 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('migration fixed')
else:
    print('pattern not found; leaving as is')
open('/tmp/mig.json', 'w', encoding='utf-8').write(json.dumps({'query': s}))
print('payload written', len(s))
