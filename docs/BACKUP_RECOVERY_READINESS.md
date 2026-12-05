# Backup and recovery readiness

Read on 2026-12-05 from the Supabase management API, project
`qxwqfeanohznaesvmwfn` (`maw3ed-campus-scheduler`, region `eu-central-1`,
status `ACTIVE_HEALTHY`, created 2026-11-03).

## What exists today

| Item | Value |
| --- | --- |
| WAL-G archiving | enabled (`walg_enabled: true`) |
| Point-in-time recovery | disabled (`pitr_enabled: false`) |
| Daily backups listed by the API | none (`backups: []`) |
| Physical backup data | empty |

In plain terms: the project has no restore point the college can fall back on
today. Supabase's automatic daily backups and PITR are plan features, and this
project does not have them enabled.

## What that means

- A bad migration, an accidental delete or a corrupted schedule document cannot
  be rolled back to a point in time.
- The application's own safety nets still apply and are worth naming, because
  they are what covers the gap in practice:
  - `campus_schedule_archive` stores full snapshots of the schedule document,
    created on demand, with a restore that re-validates before writing.
  - `campus_schedule_history` keeps the previous versions the app writes on each
    save, and `history-restore` can bring one back.
  - `campus_audit_log` records who did what, so a manual reconstruction is
    possible.
  - Every new table has a one-line rollback in `docs/CHANGELOG.md`.

## Recommended configuration

1. Enable PITR on the project (paid add-on). This is the only option that gives
   a real restore point for the whole database, including auth users.
2. Keep a weekly logical export as a second copy, outside Supabase, of the
   tables that hold college work: `campus_schedule`, `campus_schedule_history`,
   `campus_schedule_archive`, `campus_profiles`, `campus_lecturers`,
   `campus_courses`, `campus_buildings`, `campus_calendar_days`,
   `campus_delegations`, `campus_student_registry`, `campus_student_private`.
3. Do not build custom backup infrastructure before 1 and 2 are in place.

## Recovery procedure (written, not yet tested)

1. Identify the last good point: the audit log and `campus_schedule_history`
   give the version numbers and timestamps.
2. Restore the database to that point (PITR) or restore the exported tables into
   a new project.
3. If only the schedule is affected, prefer the application path: restore the
   matching `campus_schedule_archive` snapshot from `/admin/archive`, which
   re-validates the document and writes a new version instead of overwriting.
4. Verify: session count, schedule version, profile count, and that the student
   portal renders the published timetable.
5. Record the restore in the audit log (the app does this for the archive path;
   a database-level restore must be recorded by hand).

## Responsibility

The college owns the Supabase project and the billing account, so it owns the
backup plan. The agent can run an export on request and verify a restore into a
separate project, but cannot enable a paid feature.

## Restore test

Not performed. There is no staging or isolated environment to restore into, and
a restore on production is destructive. This document does not claim recovery is
verified.

## What would make recovery verified

- A second Supabase project (staging) that the same migrations and a recent
  export can be applied to.
- One scripted restore, timed, with the verification list above.
- A note of the real duration and the data loss window.
