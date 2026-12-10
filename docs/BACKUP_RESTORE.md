# Backup and restore

The project today has no restorable backup: `walg_enabled` is on (log archiving)
but `pitr_enabled` is false and the backups list is empty, which is what the Free
plan gives. This document is the plan, with prices read from Supabase's own pages
on 2026-12-10.

## What each option gives

| Option | Cost | What you get | Ceiling |
| --- | --- | --- | --- |
| Free (today) | 0 | No managed backups. Supabase's own advice is to run `supabase db dump` yourself and keep the file off-site | Free projects **pause after one week of inactivity**, so the site itself goes down |
| Pro | 25 USD/month | Daily managed backups kept 7 days, restore from the dashboard | Restore point is the last day; no second-level recovery |
| Pro + PITR, 7 days | about 130 USD/month (25 + 100; PITR is not covered by the spend cap) | Restore to any moment, seconds of granularity | 14 days = +200, 28 days = +400 |
| Nightly dump, self-run | 0 | One dump a day kept 30 days, plus a written restore drill | Needs the one-time secret below, restore is manual, and the newest copy is up to a day old |

Sources: <https://supabase.com/docs/guides/platform/backups> and
<https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery>.
The database is 13 MB today, so storage is never the constraint.

## What is in the repository now

- `.github/workflows/backup.yml` dumps the database every night at 00:00 UTC
  (02:00 Cairo), checks the dump can be listed, and keeps it as a workflow
  artifact for 30 days.
- `scripts/backup.sh` runs the same dump on any machine that has `pg_dump`.

Both need one repository secret, and until it exists the workflow says so and
exits without failing:

1. Supabase dashboard → Project Settings → Database → Connection string →
   **Session pooler**. Copy the URI.
2. GitHub → the repository → Settings → Secrets and variables → Actions → New
   repository secret: name `SUPABASE_DB_URL`, value the URI.

## Restore drill, to run once and record

1. Create a scratch Supabase project (free is enough for 13 MB).
2. Download the newest artifact from the workflow run.
3. `pg_restore --no-owner --no-privileges --dbname "<scratch connection string>" maw3ed-<stamp>.dump`
4. Run these checks against the scratch project and write the numbers in this
   file: `select count(*) from campus_profiles;` (expect 10),
   `select version from campus_schedule where id='current';`,
   `select jsonb_array_length(data->'sessions') from campus_schedule where id='current';` (expect 259),
   `select count(*) from campus_student_registry;` (expect 583).
5. Record the date, who ran it, and the numbers. A backup nobody has restored is a
   hope, not a backup.

## Recommendation

Run the nightly dump now (free, covers the worst case), and move to Pro before
the college depends on this daily: the 25 USD is worth it as much for the
one-week pause rule as for the daily backups. PITR waits until the timetable is
something the college cannot lose an hour of.
