# Database schema

Live project `qxwqfeanohznaesvmwfn`. Nine tables, all with RLS enabled and no
policies, so only the `campus-api` function (service role) reaches them.

| Table | Key columns | Purpose |
| --- | --- | --- |
| `campus_profiles` | `id` (auth user), `display_name`, `email`, `campus_role`, `department_id`, `group_id`, `active`, `schedule_years int[]` | one row per account and its role |
| `campus_schedule` | `id = 'current'`, `data jsonb`, `version int`, `updated_at`, `updated_by` | the whole timetable as one document |
| `campus_schedule_history` | `version`, `new_version`, `snapshot jsonb`, `session_count`, `action`, `actor`, `created_at` | the document each save replaced (newest 30 kept) |
| `campus_student_private` | `user_id`, `student_code`, `national_id_enc`, `national_id_hash`, `national_id_last4` | encrypted national ID and the list mask |
| `campus_student_registry` | `student_code`, `display_name`, `department_id`, `group_id`, `roster_status`, `claimed_by` | the college roster the student code is checked against |
| `campus_student_registry_retired` | same shape | codes removed from the roster, kept instead of deleted |
| `campus_audit_log` | `actor`, `action`, `target`, `created_at` | one row per change, plus one row per bulk operation |
| `campus_rate_limit` | `bucket`, `created_at` | sliding-window counters |
| `campus_setup_state` | `id = 1` | first-run bootstrap marker |

## The schedule document

```json
{
  "semester": "الفصل الدراسي الأول 2026 / 2027",
  "weekAnchor": "2026-11-28",
  "window": { "start": 8, "end": 22 },
  "departments": [{ "id": "ai", "name": "...", "short": "...", "color": "#..." }],
  "groups": [{ "id": "ai-y2-g1", "departmentId": "ai", "year": 2, "section": 1, "bigGroup": 1, "label": "..." }],
  "rooms": [{ "id": "A01", "name": "A01", "building": "A", "capacity": 40, "state": "available", "maintenance": [] }],
  "sessions": [{
    "id": "...", "title": "...", "course": "...", "instructor": "...",
    "departmentId": "ai", "groupId": "ai-y2-g1", "roomId": "A01",
    "day": 6, "week": 1, "start": 9, "end": 11, "type": "محاضرة",
    "status": "published", "approvedBy": "...", "note": "...",
    "online": { "fromRoomId": "A01", "since": "..." }
  }]
}
```

`status` is per session: `draft`, `submitted`, `department_reviewed`,
`coordinator_reviewed`, `approved`, `published`. There is no global published flag
by design.

## Known structural limits (phase 3 work)

- `instructor` and `course` are free text on the session; there are no lecturer or
  course tables yet.
- Buildings are a hard-coded list in `router.ts` (`A,G,D,F,C,Online`), not rows.
- Rooms carry `capacity` but no type, equipment or building foreign key.
- `semester` is a string on the document; there is no term table and no archive.

## Migrations

`supabase/migrations/` is the only way schema changes are made. Applied so far:
schema, student code registration, roster defaults, student private data and big
groups, security hardening, roster names, schedule history, student ID mask,
schedule roles. Every migration in the folder is additive; none drops data.
