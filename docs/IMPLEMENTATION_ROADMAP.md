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

Done in Phase 2 as well: bulk editing, the department and group screens, creator
scope in the account menu, operational reports, and the change-log labels. Open:
approval-button polish, and the responsive board on phones (the off-canvas
sidebar was taken out of the page width, but the emulated mobile viewport in the
cloud browser did not change the layout viewport, so the phone layout is not yet
verified visually).

## Phase 3 progress

- Lecturer and course records: `campus_lecturers` and `campus_courses` tables with
  read-only RLS, `/admin/catalog` screen, `lecturer-save` and `course-save`
  actions, and `catalog-import` that previews how many names and codes the
  current schedule would bring in (14 instructors, 8 courses today) before the
  college commits the import. Sessions keep their free-text fields until the
  records are linked.

- Session to catalog link: a session may carry optional `lecturerId` / `courseId`.
  Free text stays authoritative for display, exports and the portal, so unlinked
  sessions are unchanged. `schedule-save` and archive restore refuse a link whose
  lecturer or course is no longer in the catalog (`campus-api/catalog-link.ts`).
  The session form shows the two pickers only when the catalog has records.

- Academic semester archive: `campus_schedule_archive` holds a full snapshot of the
  schedule document (label, semester, session count, who took it). مسؤول النظام can
  snapshot, restore or delete from `/admin/archive`. Restore validates the snapshot
  with the current rules and writes it as a new version through the normal save path,
  so the state before the restore stays in سجل التعديلات. Rollback: drop the table.

## Phase 3 — medium-term (1-3 months)

Lecturer, course and building entities with a migration that keeps the free-text
fields; academic semester archive (three semesters); email notifications after
SMTP and recipient policy; bulk student invitations with an activation
dashboard; operational reports (room utilisation, lecturer load, approval
turnaround); advanced import/export; version management UI; student calendar view.

- Student calendar view: the portal has a month grid beside the week list. Dates are
  placed by the week anchor (odd/even weeks), today is marked, and search filters both
  views. Verified signed in as the demo student.

- Buildings: `campus_buildings` (code, name, active) with an admin screen and room
  building picks read from it. Room save validates the building against the table,
  falling back to the old fixed list when it is empty. Deleting a building that still
  holds rooms is refused. This completes the entity line of Phase 3.

## Phase 4 progress

- Academic calendar: `campus_calendar_days` holds holidays, closures and exam
  periods as dates, with an admin screen that also lists the sessions landing on
  each of them. Nothing is moved automatically: the coordinator decides.

- Admin MFA: the project already has TOTP enabled in Supabase Auth, and
  `/admin/security` lets a staff account enroll, verify and remove an authenticator.
  Requiring a second factor for admin roles is a policy switch left to the college;
  enrolling alone does not lock anyone out.

- Approval delegation: `campus_delegations` lets a department head name a
  colleague in the same department to approve for a bounded period (up to 120
  days). The edge function reads the row on every approve transition, so the
  authority expires by itself; the delegate gains that one step and nothing else,
  and the range and the department are both enforced. Every save and cancel is
  audited. The screen lives in the approvals page for heads and the system admin.

## Phase 4 — long-term

One read-only integration API, multi-college groundwork only if approved, and
automated schedule generation last, after the data model and constraints are
complete.

## Known gaps

- Delegation: the approve-as-delegate path is covered by the permission matrix and
  the delegation tests, but no live approval was run through it: all 259 sessions
  in the current schedule are published, and pushing a synthetic approval through
  the college's real schedule was not worth the risk. The refusals were exercised
  live (student, unknown address, past end date, wrong role).

- Narrow screens: the board used to overflow sideways. Two causes, both fixed: the
  timetable canvas (inline min-width by lane count) now scrolls inside
  `.schedule-column`, and the five heading buttons wrap into a two-column grid
  instead of pushing the page. Measured offline after the fix: document scrollWidth
  equals the viewport width with no element left of the edge. Still unverified at a
  true 390px: headless Chrome enforces a ~485px minimum window, and the cloud
  browser cannot produce a narrow viewport, so 390px remains an open check.

## Not in scope (documented refusals)

Native apps, internal chat, AI editing schedules, multi-college expansion before
approval, parent portal, full SIS, full LMS, biometric attendance, a custom
backup system beside the platform's, payments, fabricated metrics.
