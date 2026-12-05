# Product requirements

The owner's master brief is the specification. This file tracks what the system
must do and where each requirement stands, verified against the code on
2026-12-05.

## The 12 critical requirements

| # | Requirement | State | Evidence / next step |
| --- | --- | --- | --- |
| 1 | Structured lecturer, course, building entities | not started | free text today; phase 3, needs a mapping report first |
| 2 | Room capacity management | not started | 0 of 40 rooms carry a capacity; phase 2 |
| 3 | Published schedule protection | interim fix shipped | `publish-guard.ts`: published stays published, warning before save, audited; full revision staging in phase 3 |
| 4 | Notification system | not started | no table, no delivery; phase 2 first item after capacity |
| 5 | Semester management and archive | not started | `semester` is a string, history keeps 30 versions; phase 3 |
| 6 | Edit departments and groups in the UI | not started | they live inside the schedule document; phase 2 |
| 7 | Bulk editing | not started | one form per session today; phase 2 |
| 8 | Operational reports | not started | dashboard counts only; phase 3 |
| 9 | PDF and Excel exports | not started | ICS and JSON only; phase 2 |
| 10 | MFA for administrators | not started | needs Supabase auth configuration and an owner decision; phase 4 |
| 11 | National ID retention and privacy policy | partial | encryption, mask, audited reveal and export are in place; retention period is an institutional decision (decision 11) |
| 12 | Verified backup and restore | not started | no documented policy; needs the plan details and a restore rehearsal |

## The owner's 15 decisions, as they bind the code

1. 30-minute increments: **not yet** — sessions store whole hours.
2. Study days configurable: **not yet** — all seven days are offered.
3. Two-week model now, extendable later: satisfied today (`week: 1 | 2`).
4. Published editing: warning required (shipped); revision workflow pending.
5. Cancelled sessions are kept, not deleted: **no cancelled status yet**.
6. Keep at least three semesters: **not possible yet** (no term entity).
7. Room data introduced gradually, capacity mandatory later: capacity fields exist,
   no validation.
8. Exams out of scope: respected, nothing built.
9. In-app notifications first, email optional: nothing built yet.
10. Bulk invitations with an activation dashboard: not built; 1 of 583 activated.
11. Retention: configurable rules needed; period is an open institutional decision.
12. Daily backups with a recorded restore test: open, needs plan and rehearsal.
13. No multi-college now; design to avoid restructuring: respected.
14. Duplicate lecture for the same group is a warning, not a block: satisfied
    (`findWarnings`, non-blocking).
15. One controlled read-only integration point if needed: not built; no public API.

## What is explicitly out of scope

Native apps, internal chat, AI editing or publishing schedules, multi-college
expansion before approval, parent portal, full SIS, full LMS, biometric
attendance, a separate backup system, payments, fabricated metrics.
