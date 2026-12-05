# Testing report

Last run: 2026-12-05, commit `a87e61e` + phase 1 changes, local `main`.

## Automated

| Suite | Command | Result |
| --- | --- | --- |
| Unit and rule tests | `npx vitest run` | 12 files, 118 tests, all passing |
| Type check | `npx tsc --noEmit` | clean |
| Lint | `npx eslint .` | 0 errors, 31 pre-existing warnings |
| Production build | `next build` | passes |
| Edge function type check | `deno check` | 16 pre-existing `authUser possibly undefined` errors in `router.ts`, none new |
| CI | GitHub `verify` workflow | green on every push |

What the suites cover: conflict detection (room, instructor, group, maintenance,
duplicate warning), the session window and duration rules, the full permission
matrix compared across the Next and Deno copies, CSV parsing and per-row
validation, ICS formatting including the Cairo DST transitions, review-step
selection, the national-ID mask formatter, grid geometry, and published-edit
protection.

## Manual, against the live deployment

- Approval chain exercised end to end on a throwaway department: submit,
  department review, coordinator review, approve, publish; publish before
  approval refused (409); editing another department refused (403).
- Conflict refusal on a real save (409) and maintenance blocking a room.
- History restore, audited.
- National ID: masked list, audited reveal, audited full export, backfill counts.
- Students screen: masked last four digits, reveal toggle, audit rows.

## Not tested, and why

- Database backup and restore: depends on the Supabase plan, not exercised.
- Email delivery: no SMTP configured.
- RLS policy behaviour per role: there are no policies to test; the function is
  the only entry point. Verified by attempting direct table reads with the
  publishable key.
- Accessibility conformance: no automated audit run yet; keyboard and screen
  reader passes are outstanding.
- Load behaviour above the current 259 appointments.
