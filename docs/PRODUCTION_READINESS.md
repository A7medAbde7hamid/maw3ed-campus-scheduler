# Production readiness

Verdict as of 2026-12-05 13:35 local, repository HEAD `27207dc`:
**ready after actions.** The system is live, the delegation screen is deployed
and working, and the permission model holds under direct API attack. What keeps
it from plain "ready" is the absence of database backups and point-in-time
recovery, plus four decisions only the college can make.

## What is ready

| Area | State | Evidence |
| --- | --- | --- |
| Build | clean | `tsc --noEmit` clean, `vitest run` 149/149, `eslint` 0 errors (43 warnings), `next build` ok |
| Production app | serving current code | `/admin/delegations` 200 and rendering after the 11:28Z deployment; six admin routes 200 |
| Student portal | serving | `maw3ed-student-portal.vercel.app` 200 |
| Delegation feature | working end to end within its rules | see `DELEGATION_TEST_REPORT.md`: 12 live cases passed, RLS refused a direct insert with a user token (42501) |
| Excel import | working through the real file input | `REAL_WORLD_TESTING.md`: valid file accepted, bad file reported per row, no crash on a text file |
| Row level security | on for all 16 tables, policies on the 6 that hold readable data | `SECURITY_VERIFICATION.md` |
| Edge function | rejects unauthenticated calls (401), no wildcard CORS | same document |
| Audit trail | 71 rows covering account, schedule, calendar and delegation actions | `SELECT count(*)` on the audit table |
| Change history | every schema change documented with a rollback line | `docs/CHANGELOG.md` |
| Deployed-version visibility | `/api/version`, change log header, `health.build` | `/api/version` answers on production with commit `f0f8bbb` and deployment `dpl_5TD6vaeLnRHqANqFRddhB6mMiPZZ`; `health.build` was verified at 13:33Z |

## Actions required before it is "ready" without qualification

1. **Database backups.** A free nightly dump workflow is now in the repository
   (`docs/BACKUP_RESTORE.md`, `.github/workflows/backup.yml`); it needs the
   `SUPABASE_DB_URL` repository secret. The paid options are costed in that
   document. `walg_enabled` is true but `pitr_enabled` is false and the
   backups list is empty: there is no restorable daily backup today. This is a paid
   Supabase plan item. Until it is bought, the only recovery path is the schedule
   archive and the changelog. Owner: the college.
2. **Point a monitor at `health`.** The action returns `{ok, storage, build}` with
   503 when the database is unreachable. A free uptime checker on
   `POST /functions/v1/campus-api {"action":"health"}` with an alert to the
   administrator closes the "nobody notices" gap. Not configured from here because
   it needs a destination mailbox the college chooses.
3. **Four college decisions** in `COLLEGE_DECISIONS_REGISTER.md`: outbound email
   policy, source of the invitation list, whether to enforce MFA for administrators,
   and whether to import the real course catalog now.
4. **A staging project** (or an approved quiet window) for the published-schedule
   chain and the 390 px mobile pass, neither of which can be exercised safely
   against live published data.

## Known gaps that are documented, not hidden

- An expired delegation and "the delegate actually approves" cannot be reached live
  today: every one of the 259 sessions is published, and the stage check fires before
  the role check. Both are covered by unit tests only. `DELEGATION_TEST_REPORT.md`.
- A header-only import file is ignored silently instead of saying "no rows".
  Cosmetic; `REAL_WORLD_TESTING.md` finding E1.
- `next build` warns about the ESLint warnings that remain; none are errors.
- The cause of the 90-minute Vercel deploy stall was never established from outside
  (no webhook, no readable app installation). The version endpoint now makes the
  next occurrence obvious within one request.
