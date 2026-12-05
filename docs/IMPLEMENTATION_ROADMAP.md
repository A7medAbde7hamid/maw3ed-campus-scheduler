# Implementation roadmap

Derived from the owner's master brief (phase 0-4) and the product gap analysis of
2026-12-05. Order is dependency order, not preference.

## Phase 0 — discovery (done 2026-12-05)

Architecture map, feature inventory (63 items), confirmed issue list, database
relationship map, permission matrix, risk list, dependency map. See
`ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `ROLE_PERMISSION_MATRIX.md`,
`PRODUCT_REQUIREMENTS.md`.

## Phase 1 — immediate fixes (in progress)

| # | Item | State |
| --- | --- | --- |
| 1 | Grid drawn from the configured window (was fixed 9-17) | done |
| 2 | Confirmation before saving changes that reach students | done |
| 3 | Explicit confirmation before a full national-ID export | done |
| 4 | Unify the two student screens | pending |
| 5 | Import permission: keep system-admin, document the grant path | documented, no code change |
| 6 | Returned schedules reach the creator with the reason | pending (needs notifications) |
| 7 | Published appointments stay published through an edit | done (interim guard) |
| 8 | Re-verify conflict detection | verified (tests + live save refusals) |
| 9 | One time window everywhere | done for the grid; half-hour increments pending |
| 10 | High-severity audit findings on these workflows | reviewed, none open |

Half-hour increments (decision 1) need a duration model: sessions store whole
hours today. Planned as the first item of phase 2 because it touches the grid,
forms, CSV import, ICS export and the server validator together.

## Phase 2 — short-term (2-4 weeks)

Room capacity and type, in-app notifications, bulk editing, department/group
editing, PDF and Excel export, change history on records, creator assignment
scopes (already enforced; needs UI clarity), approval workflow polish, room
maintenance improvements, responsive grid.

Done so far in Phase 2:

- Half-hour durations (`lib/time.ts`, validators, form options, ICS minutes, CSV
  import) — `1cd9495`, verified on the live board.
- Notifications for the approval chain (`campus_notifications`, `notify-rules.ts`,
  bell reads them) — `a49979a`.
- Room capacity and kind editable from the rooms admin page (`room-update`) —
  `9223ada`.
- Warning when a session sits in the wrong kind of room (`lib/room-fit.ts`) —
  `1c29b92`.
- Excel and printable PDF export of the timetable (`lib/export.ts`) — `fc44077`.
- Change log labels for the newer audit actions — `08ce2f8`.

Still open in Phase 2: bulk editing, department/group editing UI, creator
assignment clarity, approval workflow polish, responsive grid. Capacity warnings
need a per-group student count, which the schedule does not carry yet.

## Phase 3 — medium-term (1-3 months)

Lecturer, course and building entities with a migration that keeps the free-text
fields; academic semester archive (three semesters); email notifications after
SMTP and recipient policy; bulk student invitations with an activation
dashboard; operational reports (room utilisation, lecturer load, approval
turnaround); advanced import/export; version management UI; student calendar view.

## Phase 4 — long-term

Academic calendar (holidays, closures), administrative MFA rollout, approval
delegation, one read-only integration API, multi-college groundwork only if
approved, and automated schedule generation last, after the data model and
constraints are complete.

## Not in scope (documented refusals)

Native apps, internal chat, AI editing schedules, multi-college expansion before
approval, parent portal, full SIS, full LMS, biometric attendance, a custom
backup system beside the platform's, payments, fabricated metrics.
