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

## What is running now (2026-12-12)

- `.github/workflows/backup.yml` dumps the database every night at 00:00 UTC
  (02:00 Cairo), checks that the dump can be listed, and keeps it as a workflow
  artifact for 30 days. It dumps the `public` schema (the app) and `auth` (the
  accounts). Storage objects are files, not rows, so they are not in a dump.
- The dump runs inside the `postgres:17` image, because the server is PostgreSQL
  17 and a `pg_dump` older than the server refuses the job.
- `scripts/backup.sh` runs the same dump on any machine that has `pg_dump` 17.
- `scripts/restore_checks.sql` holds the counts a restore has to produce.
- `.github/workflows/restore-drill.yml` restores the newest dump and prints those
  counts. Run it by hand from the Actions tab.

The repository secret `SUPABASE_DB_URL` is set. It is the session-pooler URI
(`aws-1-eu-central-1.pooler.supabase.com:5432`) for a dedicated role, not the
`postgres` superuser:

- `maw3ed_backup`: `LOGIN`, member of `pg_read_all_data`, `BYPASSRLS`, `USAGE` on
  `public`. It can read every row and change nothing.
- It needs `BYPASSRLS` because RLS is on for every campus table, and a plain read
  grant without it returns zero rows instead of the data.
- The `postgres` superuser password is not in the repository, the workflow or the
  vault. The backup never needs it.

To create the role again on a new project (run as `postgres`, generate the
password yourself):

```sql
create role maw3ed_backup login password '<generated>';
grant pg_read_all_data to maw3ed_backup;
alter role maw3ed_backup bypassrls;
grant usage on schema public to maw3ed_backup;
```

To remove it: `drop owned by maw3ed_backup; drop role maw3ed_backup;` and delete
the repository secret.

## First dump and the restore drill (both ran on 2026-12-12)

- Dump: run `48975123582`, 12:38 UTC, 249 KB on disk (121 KB as the uploaded
  artifact), `pg_restore --list` passed, artifact kept until 2027-01-11.
- Drill: run `48976186019`, success with no `pg_restore` errors. It starts a
  throwaway PostgreSQL 17 in the runner, creates the Supabase roles and the `auth`
  schema the dump expects, restores `auth` and then `public`, and prints:

  ```
  profiles=10
  registry=583
  version=35
  sessions=259
  users=10
  ```

  Those are the production numbers, so the dump carries every row.

What the drill proves: the archive decompresses, restores into a real PostgreSQL
17, and keeps the accounts and the timetable intact. What it does not prove: a
restore inside Supabase itself, which needs the project's database password, and
nothing about storage files. If a restore inside Supabase is ever needed, create a
free project, run `pg_restore --schema=auth` then `--schema=public` against its
session-pooler URI, and compare the same five numbers.

## Recommendation

Run the nightly dump now (free, covers the worst case), and move to Pro before
the college depends on this daily: the 25 USD is worth it as much for the
one-week pause rule as for the daily backups. PITR waits until the timetable is
something the college cannot lose an hour of.
