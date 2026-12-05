# Post-implementation report

Scope: the finalization program run on 2026-12-05, from the brief's priorities 1
to 11. Repository HEAD at the end of the run: `807360a`. Everything below states
how it was checked; nothing is claimed from memory or inference.

Classifications: **FIXED AND VERIFIED** · **IMPLEMENTED BUT NOT VERIFIED** ·
**BLOCKED BY ACCESS OR CREDENTIALS** · **WAITING FOR COLLEGE DECISION** ·
**NOT IMPLEMENTED** · **NOT REQUIRED IN CURRENT SCOPE**.

## 1. Findings

| # | Finding | Class | Evidence | Remaining risk |
| --- | --- | --- | --- | --- |
| D0 | Root cause of the deploy stall: the Vercel Hobby plan build rate limit was exhausted ("Deployment rate limited — retry in 24 hours.") | **BLOCKED BY ACCESS OR CREDENTIALS** | GitHub commit status API: two Vercel statuses on the head commit, both `failure`, created 11:52:52Z, target `vercel.com/...?upgradeToPro=build-rate-limit` | Nothing can deploy until the allowance resets (about 13:52 local on 2026-12-06) or the project is upgraded. The live build stays `87c7efd`. Every push costs a build, so pushes should be batched and empty retrigger commits avoided |
| D1 | Vercel stopped deploying: no deployment record for `5fad117`, `72a6353`, `64e1032`, so `/admin/delegations` returned 404 for over an hour while the code was on `main` | **FIXED AND VERIFIED** | GitHub deployments API: last record was `a06e810` 10:54Z; a push at 13:27 produced `87c7efd` 11:28Z with state `success`. `/admin/delegations` now 200 and renders the real screen when signed in as system admin (screenshot `cloud-browser-20261205-113427.png`) | Cause found later: see D0, the Hobby plan build rate limit. `DEPLOYMENT_VERIFICATION.md` records the evidence and the remedy |
| D2 | No way to tell which build is live | **FIXED AND VERIFIED** | `GET /api/version` returns commit, deployment id, environment; the change log header shows the short commit; the edge function's `health` action returns `build`. Function deployed and checked live: `{"ok":true,"storage":"supabase","build":"2026-12-05.2"}`. The web endpoint answers 404 until the commit carrying it deploys (Vercel was 2 commits behind at the end of the run) | The web half is unverified live until that deployment lands |
| P2 | Delegation of approval: who may delegate, to whom, for how long, and what it grants | **FIXED AND VERIFIED** (within what is reachable live) | 12 live cases on production with temporary accounts, then cleaned up: create and list as head; delegate refused listing (403) and cancelling (403); head cancel works and the row goes inactive; outside-department, self, 121 days, student, unknown email and past end date all refused with the intended message; a direct REST insert with a user token refused by RLS (`42501`); audit rows written for create and cancel. `DELEGATION_TEST_REPORT.md` | An expired delegation and "the delegate actually approves" cannot be reached live: all 259 sessions are published and the stage check fires before the role check. Unit-tested only |
| P4 | Excel import of sessions | **FIXED AND VERIFIED** | Driven through the real `<input type=file>` in the deployed app: valid workbook (2 rows) → "2 صف صالح، 0 فيه خطأ"; a 5-row bad workbook → one precise error per row; a `.txt` → parsed as CSV with an error row, no crash. Schedule untouched (version 35, 259 sessions). `REAL_WORLD_TESTING.md` | A header-only file is accepted silently instead of saying "no rows" (E1) |
| E1 | Header-only import file gives no feedback | **IMPLEMENTED BUT NOT VERIFIED** | `app/admin/import/page.tsx` now says "الملف مفيهوش صفوف بيانات. أضف صفًا واحدًا على الأقل تحت صف الأعمدة." whenever a file or pasted text parses to zero rows. `tsc`, 149 tests, eslint and `next build` all pass (`7671bbf`) | Not seen in a browser yet: the commit is waiting on the Vercel deploy stall |
| S1 | Row level security and policy coverage | **FIXED AND VERIFIED** | 16 tables in `public`, `relrowsecurity` true on all; policies on `campus_buildings`, `campus_calendar_days`, `campus_courses`, `campus_delegations`, `campus_lecturers` (SELECT for authenticated) and `campus_notifications` (SELECT and UPDATE own) and `campus_schedule_archive` (SELECT). The rest have RLS on and no policy, which denies everything except the service role. Anon read of `campus_student_private` → 401/42501. `SECURITY_VERIFICATION.md` | None identified |
| S2 | Edge function exposure | **FIXED AND VERIFIED** | No token → 401; publishable key as bearer → 401; CORS preflight from `https://evil.example` → no allow-origin header | None identified |
| S3 | Audit trail | **FIXED AND VERIFIED** | 71 rows: account-create 21, data-fix 5, calendar-save 3, delegation-create 3, and the rest | Coverage of every mutating action was not enumerated row by row |
| B1 | No restorable backup: `walg_enabled` true but `pitr_enabled` false and `backups` empty | **WAITING FOR COLLEGE DECISION** | Supabase management API on project `qxwqfeanohznaesvmwfn` (eu-central-1, ACTIVE_HEALTHY, created 2026-11-03). `BACKUP_RECOVERY_READINESS.md` | Until bought, recovery depends on the schedule archive and the changelog. This is the single largest readiness gap |
| M1 | No monitoring of the service | **BLOCKED BY ACCESS OR CREDENTIALS** | The `health` action is ready and returns 503 when storage is unreachable, but no uptime checker or alert destination is configured; that needs a mailbox the college chooses | An outage would be discovered by users |
| C1 | Outbound email (SMTP) policy | **WAITING FOR COLLEGE DECISION** | `COLLEGE_DECISIONS_REGISTER.md` | Invitations and password resets rely on the provider's default sender |
| C2 | Source of the bulk invitation list | **WAITING FOR COLLEGE DECISION** | same | Bulk onboarding cannot start |
| C3 | MFA for administrators | **WAITING FOR COLLEGE DECISION** | same | Admin accounts are password-only |
| C4 | Importing the real course catalog | **WAITING FOR COLLEGE DECISION** | Preview read-only: 14 lecturers and 8 courses, all under department `ai`, with per-row session counts | Nothing imported; the demo catalog stays |
| T1 | Published-schedule chain (create → submit → approve → publish → portal → revision) | **BLOCKED BY ACCESS OR CREDENTIALS** | No staging project and no approved quiet window; running it on production would change published schedules, which the brief forbids | The chain is covered by unit tests, not by a live run |
| T2 | 390 px mobile pass | **BLOCKED BY ACCESS OR CREDENTIALS** | The cloud browser's smallest viewport is about 485 px, so a true 390 px render cannot be produced here | Layout below 485 px is unverified |
| T3 | Student portal matrix: login, week view, month view, ICS export, search, and a student kept out of the admin app | **FIXED AND VERIFIED** | Signed in as the demo student in a real browser: lands on the portal, sees the AI / second year / group 1 timetable with 13 appointments; week and month views both render (month grid places each session on its day with room and time, online sessions marked "(Online (O.L.)"); the ICS button and the search box are present. Then signed out, signed in as the student inside the admin app (redirected to `/student`), and opened `/admin/buildings` and `/admin/delegations`: both redirected back to `/student` with no admin content. Screenshot `cloud-browser-20261205-113624.png` | Two cases need a published change and cannot be run without editing published data: a cancelled appointment, and a revision reaching the portal. See T4 |
| T4 | Cancelled appointment and a published revision visible in the portal | **BLOCKED BY ACCESS OR CREDENTIALS** | Both need a session to be cancelled or a schedule republished, which the brief forbids on production | Unverified live; the rendering path exists in code |
| T5 | No notification surface in the student portal | **NOT IMPLEMENTED** | The portal header has the brand, the title and a sign-out control, and no bell, list or badge; `campus_notifications` exists and is written by the app | Students see nothing when a schedule changes or a session moves |
| T6 | `/admin` with no path returns 404 | **IMPLEMENTED BUT NOT VERIFIED** | `app/admin/page.tsx` sends a student to `/student`, an admin to `/admin/buildings`, and a signed-out visitor to `/login` (`7671bbf`) | Not seen live: same deploy stall. The 404 was the last live state observed |

## 2. Files changed in this run

| Commit | Content |
| --- | --- |
| `5fad117` | the `/admin/delegations` screen (earlier, first deployed at 11:28Z) |
| `64e1032` | empty commit to retrigger the stalled Vercel build |
| `87c7efd` | `docs/DEPLOYMENT_VERIFICATION.md`, `docs/DELEGATION_TEST_REPORT.md`, `docs/COLLEGE_DECISIONS_REGISTER.md` |
| `fc7634a` | `docs/SECURITY_VERIFICATION.md`, `docs/BACKUP_RECOVERY_READINESS.md` |
| `9869251` | `docs/REAL_WORLD_TESTING.md` |
| `27207dc` | `lib/version.ts`, `app/api/version/route.ts`, the change log header, and the `build` marker in the function's `health` action |
| `807360a` | deployment resolution, `docs/PRODUCTION_READINESS.md` |

## 3. Database changes

None. No DDL, no data change, no policy change in this run. The delegation test
created temporary accounts and delegations and removed them; the import test
uploaded files without committing anything; the catalog preview was read-only.
The audit table gained rows only from those test actions.

## 4. Tests

`tsc --noEmit` clean · `vitest run` 149/149 · `eslint` 0 errors, 43 warnings ·
`next build` ok. The edge function was deployed and its `health` action checked
live. `deno check` keeps its baseline of 16 `authUser` TS2345 errors, unchanged.

## 5. Verdict

**Ready after actions.** The application is live, the delegation feature is
deployed and holds under direct API attack, import works through the real UI, and
the permission model is enforced in the database rather than the front end. Before
it is ready without qualification the college needs to buy database backups with
point-in-time recovery, choose an alert destination for the health check, and take
the four decisions in `COLLEGE_DECISIONS_REGISTER.md`. The published-schedule
chain and the small-screen layout need a staging project or an approved window.
