# Role and permission matrix

Canonical source: `lib/permissions.ts` (Next) and
`supabase/functions/campus-api/permissions.ts` (Deno), kept identical by
`tests/permissions.test.ts`. This file describes them; the code decides.

Every check runs inside `campus-api`. The interface only hides buttons.

## Roles

| Role | Sees | Does |
| --- | --- | --- |
| `system_admin` | everything | accounts, rooms, maintenance, schedule settings, history and restore, final approval, publish, student records |
| `department_head` | their department | approve or return their department's submitted sessions, pass work through review steps |
| `schedule_coordinator` (general scheduling manager) | the whole timetable (read) | edit their own department, maintenance, CSV import (admin-gated screen), send to review, general review, publish what the head approved |
| `department_officer` (department scheduling manager) | their department | edit their department, review what their creators submit, assign creator years |
| `schedule_creator` | their department, only the years assigned to them | add/edit/delete sessions in those years, submit for review |
| `student` | published sessions of their own group, and only the rooms those use | view and export ICS |

## Server actions by role

- system_admin only: `accounts-list`, `account-create`, `account-update`,
  `audit-list`, `students-list`, `students-reveal`, `students-mask-backfill`,
  `students-options`, `registry-lookup`, `student-create`, `student-update`,
  `student-delete`, `pending-registrations`, `settings-save`, `history-list`,
  `history-restore`, `history-export`, `room-create`, `session-online`.
- system_admin or schedule_coordinator: `maintenance-create`, `maintenance-delete`.
- Any editing role, inside its own scope: `schedule-save`.
- Public: `health`, `setup-status`, `registration-options`, `student-register`,
  `bootstrap-check`. `bootstrap-admin` once, for the owner address only.
  `student-claim` needs a confirmed email and an unused code.

## Approval chain

`submit` → `department_review` → `coordinator_review` → `approve` → `publish`,
plus `return` from any review stage (which stores a reason on the session).

Pass-through: a department head or the system admin may move work past a review
nobody acted on, so a missing reviewer cannot stall the timetable.

Publishing: the general scheduling manager publishes from the approvals screen,
only what the head approved; the system admin publishes from `/admin/review`.
The server refuses publish before approval (409).

## Scope rules that are easy to get wrong

- A creator is limited to the years in `campus_profiles.schedule_years`; a
  session outside them is refused with 403 even if the payload is hand-built.
- Every non-admin save is diffed against the server's own copy of the sessions
  outside the caller's scope; any difference is a 403, so a crafted payload
  cannot edit another department.
- Untouched sessions keep their status; only new or edited ones return to draft —
  except published ones, which stay published (see `publish-guard.ts`).
- Import is a system-admin screen. Broadening it to a coordinator requires an
  explicit grant, not a silent change (product brief 9.3).
