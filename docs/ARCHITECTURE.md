# Architecture

Verified against commit `a87e61e` on 2026-12-05. Update this file when the shape changes.

## Two applications, one backend

| App | Path | Deployed at | Who signs in |
| --- | --- | --- | --- |
| Admin board | `app/` | `maw3ed-campus-scheduler.vercel.app` | system_admin, department_head, schedule_coordinator, department_officer, schedule_creator |
| Student portal | `apps/student-portal/` | `maw3ed-student-portal.vercel.app` | students |

`app/student/page.tsx` is a second, older student screen inside the admin app. It is
reachable at `/student` and is scheduled for removal in phase 1 (item 4) so the two
student surfaces cannot drift apart.

## Request path

1. The browser calls the Next route handlers under `app/api/**` (server side), which
   forward to the Supabase Edge Function `supabase/functions/campus-api` with the
   caller's Supabase access token. The student portal calls the same function
   directly from the browser with the publishable key and the user's token.
2. `router.ts` verifies the session (`auth.ts`), loads the caller's profile, and
   dispatches on `body.action` (30 actions). Every action checks the role and the
   scope (department, assigned years, group) **on the server**.
3. Data access uses the service-role key inside the function only. No service key
   is ever shipped to the browser.

## Data

One JSON document holds the timetable: `campus_schedule` row `id = 'current'`
with `data`, `version`, `updated_at`, `updated_by`. Departments, study groups,
rooms (with maintenance), sessions, `semester`, `weekAnchor` and the session
`window` all live inside that document. Each successful save increments `version`
with an optimistic `eq("version", currentVersion)` guard and records the replaced
document in `campus_schedule_history`.

Supporting tables: `campus_profiles` (roles), `campus_student_private`
(encrypted national ID, student code, mask), `campus_student_registry`
(college roster, 583 codes), `campus_student_registry_retired`,
`campus_audit_log`, `campus_rate_limit`, `campus_setup_state`.

## Business rules live in shared, tested modules

| Rule | Module | Mirrored in the function | Drift guard |
| --- | --- | --- | --- |
| Conflict detection | `lib/conflicts.ts` | `schedule-model.ts` (`findIssues`) | `tests/conflicts.test.ts` |
| Session window and durations | `lib/schedule-rules.ts` | `rules.ts` | `tests/schedule-rules.test.ts` |
| Approval chain | `lib/permissions.ts` | `permissions.ts` | `tests/permissions.test.ts` |
| Published-edit protection | `supabase/functions/campus-api/publish-guard.ts` | same file, imported by `router.ts` | `tests/grid.test.ts` |
| Grid geometry | `lib/grid.ts` | — | `tests/grid.test.ts` |

The edge function cannot import from `lib/`, so the first three are duplicated on
purpose and a unit test compares both copies. Where a rule can live in one file
that both sides import (the publish guard), it does.

## Security posture

- RLS is enabled on every table with **no policies**: the browser cannot read or
  write any table with the publishable key.
- CORS allows the two official origins plus `EXTRA_ALLOWED_ORIGINS`.
- Rate limits cover registration, code claiming, registration options and bootstrap.
- National IDs are encrypted with AES-GCM; the list reads a stored last-four mask
  and never decrypts. Reveal and full export are audited.
- CSP: the enforced policy still allows inline scripts; `middleware.ts` sends a
  Report-Only nonce policy. Enforcing it is a decision recorded in
  `docs/security-notes.md`.
