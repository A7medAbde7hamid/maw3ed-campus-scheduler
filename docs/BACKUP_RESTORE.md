# Backup and restore

**Production backups are paused as of 2026-12-12.** Do not upload production
backups to this repository, to GitHub Actions artifacts or cache, or to any
link-shared location. The backup and restore workflows have been removed.

The Supabase Free plan does not provide the managed backup and recovery options
listed below. Prices were checked against Supabase on 2026-12-10.

## What each option gives

| Option | Cost | What you get | Ceiling |
| --- | --- | --- | --- |
| Free (today) | 0 | No managed backups. Supabase's own advice is to run `supabase db dump` yourself and keep the file off-site | Free projects **pause after one week of inactivity**, so the site itself goes down |
| Pro | 25 USD/month | Daily managed backups kept 7 days, restore from the dashboard | Restore point is the last day; no second-level recovery |
| Pro + PITR, 7 days | about 130 USD/month (25 + 100; PITR is not covered by the spend cap) | Restore to any moment, seconds of granularity | 14 days = +200, 28 days = +400 |
| Nightly dump, self-run | 0 | One dump a day kept 30 days, plus a written restore drill | Needs approved private storage and automation outside this repository |

Sources: <https://supabase.com/docs/guides/platform/backups> and
<https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery>.
The database is 13 MB today, so storage is never the constraint.

## Before resuming backups

1. Have the data owner approve a private backup destination and access list.
2. Run backups outside this repository with a narrowly scoped credential. Store
   encrypted copies in the approved destination, enforce the 30-day retention
   policy there, and verify that no anonymous or link-only access is possible.
3. Test recovery in an isolated PostgreSQL 17 instance. Restore `auth` before
   `public` and require both restores to finish without errors. Compare
   `scripts/restore_checks.sql` with counts taken at backup time. Keep any test
   copies in the same approved environment and remove them when finished.
4. Protect any recovery keys and other project secrets separately. A database
   dump does not back up Storage objects or Edge Function secrets, and a plain
   PostgreSQL drill does not prove a full managed Supabase recovery.

Only run `scripts/backup.sh` on a trusted machine, with PostgreSQL 17 and an
approved private output path. Do not upload the output to Actions or commit it.
