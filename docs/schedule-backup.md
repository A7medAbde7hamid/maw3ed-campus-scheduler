# Schedule backup and recovery

The schedule lives in one row: `campus_schedule` with `id = 'current'`. Every
successful change bumps `version` and replaces the whole `data` column, so before
this change there was no way back from a bad save or a bad import.

`campus_schedule_history` keeps what each save replaced.

## What is stored

One row per successful replacement of the schedule:

| column | meaning |
| --- | --- |
| `version` | the version that was replaced |
| `new_version` | the version that replaced it |
| `snapshot` | the full schedule as it was before the change |
| `session_count` | number of sessions in the snapshot, for listings |
| `action` | `schedule-save`, `schedule-restore`, `schedule-import`, `maintenance-create`, `room-create`, `settings-save`, … |
| `actor` | the profile that made the change |
| `created_at` | when |

The table has row level security on and **no policies**, so only the service role
(the `campus-api` edge function) can read or write it. The function checks the
caller is `system_admin` before returning anything.

## Retention

The edge function keeps the newest **30** rows and deletes anything older right
after each insert. A snapshot is the whole schedule: with a few hundred sessions
that is roughly 100–300 KB per row, so the ceiling is a few megabytes. If the
college later wants a longer history, raise `HISTORY_KEEP` in
`supabase/functions/campus-api/index.ts` and re-check the storage.

## Applying the migration

`supabase/migrations/20261205090000_schedule_history.sql`

It only creates a new table, one index, and the RLS setting. It does not touch
`campus_schedule`, so it is additive and safe to apply on a live database; it was
prepared but **not executed**.

```bash
supabase db push          # or paste the file into the SQL editor
```

After applying, history starts with the next save. Earlier versions cannot be
reconstructed; nothing backfills them.

If the function runs before the migration is applied, it detects the missing
table once, logs it, and keeps saving normally. `/admin/history` shows that the
log is not enabled instead of failing.

## Restoring a version

1. Open `/admin/history` as a system administrator.
2. Find the version you want, press **رجوع لهذه النسخة**, then **تأكيد الرجوع**.
3. The page sends the version number it was showing. If the schedule has changed
   since the page loaded, the restore is refused with a message to reload, so a
   stale tab can never overwrite a colleague's save.
4. The current state is written to history first, then the chosen snapshot
   replaces the schedule and the version goes up by one. A restore is itself
   undoable.
5. The action is recorded in `campus_audit_log` as `schedule-restore`.

The snapshot is validated with the same rules as a save before it is applied, so
a corrupted or hand-edited row cannot be restored into the live schedule.

## Exporting a backup

`/admin/history` → **تصدير نسخة احتياطية JSON** writes
`maw3ed-schedule-v<version>.json` containing:

```json
{ "version": 42, "exportedAt": "2026-12-05T…", "schedule": { "departments": [], "rooms": [], "sessions": [], "groups": [], "published": false, "semester": "", "weekAnchor": "2026-11-28" } }
```

Keep the file somewhere outside the app. To restore it by hand (for example on a
fresh project), send its `schedule` object as the body of `PUT /api/schedule` as a
system administrator; that path writes the schedule and records a history row.

## Audit log

Bulk changes are now written in batches, one row per added, removed or edited
session, plus one `schedule-save` row that summarises the operation and names the
version it produced. The old code stopped at 20 rows per kind and replaced the
rest with a single "extra changes" row. If an audit insert fails, the response
carries a warning instead of failing silently.

`campus_audit_log` has no automatic retention. It grows by a few rows per save;
if it ever needs trimming, keep at least a full term.
