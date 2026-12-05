# Security verification

Focused review of the implementation as it stands on `main` at `87c7efd`,
2026-12-05. Every row states how it was checked. Nothing here was weakened to
make a test pass, and no personal data appears in this document.

## 1. Row level security

All 16 tables in `public` have RLS enabled (`pg_class.relrowsecurity`). Policies:

| Table | Policy | Command | Role |
| --- | --- | --- | --- |
| campus_buildings | campus_buildings_read | SELECT | authenticated |
| campus_calendar_days | campus_calendar_days_read | SELECT | authenticated |
| campus_courses | campus_courses_read | SELECT | authenticated |
| campus_delegations | campus_delegations_read | SELECT | authenticated |
| campus_lecturers | campus_lecturers_read | SELECT | authenticated |
| campus_notifications | campus_notifications_select_own | SELECT | authenticated |
| campus_notifications | campus_notifications_update_own | UPDATE | authenticated |
| campus_schedule_archive | campus_schedule_archive_read | SELECT | authenticated |

The remaining tables (`campus_schedule`, `campus_profiles`, `campus_audit_log`,
`campus_student_private`, `campus_student_registry`, `campus_rate_limit`,
`campus_schedule_history`, `campus_setup_state`,
`campus_student_registry_retired`) have RLS on and no policy at all, which
denies every client. They are reachable only through the edge function with the
service key. That is the intended shape: the browser never reads the schedule
document, the profile table or the audit log directly.

There is no INSERT, UPDATE or DELETE policy on any of the new tables, so a
signed-in user cannot write one directly. Confirmed live: a REST insert into
`campus_delegations` with a valid user token returned `403` / `42501` "new row
violates row-level security policy".

## 2. Edge function authorization

| Check | Result |
| --- | --- |
| Call with no bearer token | `401` "سجّل الدخول أولًا." |
| Call with the publishable key as bearer | `401` "الجلسة غير صالحة." |
| Role check per action | every action calls `hasRole`/`profile.campus_role` and refuses with a specific message |
| Department boundary | department-scoped actions compare `session.departmentId` with `profile.department_id` |
| Creator scope | `coversYear` limits a schedule creator to the years on the profile |
| Delegation | `delegatedApprove` is set only for the approve transition, only for a non-admin, only for an active row covering today, only for the delegate's own id |
| Direct table read with the anon key | `401` / `42501`, no grant to `anon` |

The role rules exist twice (`lib/permissions.ts` and
`supabase/functions/campus-api/permissions.ts`) and `tests/permissions.test.ts`
runs the full matrix against both, so the two copies cannot drift.

## 3. CORS

`withCors` sets `access-control-allow-origin` only when the request's `Origin`
is in `officialOrigins` (the two college hosts). Live check: a preflight from
`https://evil.example` came back with no allow-origin header, so a browser on
another origin cannot read the response.

## 4. Secrets

- The browser holds the publishable key only.
- The service key exists only in the edge function's secrets.
- `NATIONAL_ID_KEY` exists only in the edge function's secrets; the ID is never
  decrypted to draw a list, the list reads `national_id_last4`.
- No secret is committed: `.env*` is ignored, and the vault holds the
  credentials the agent uses.

## 5. Personal data

- Masking: the students screen shows the last four digits only.
- Reveal: full numbers are revealed one at a time through `students-reveal`,
  which writes a `national-id-reveal` audit row (2 in the log today).
- Export: CSV and PDF with full numbers require an explicit confirmation that
  states the file holds personal data and that the export is recorded; the
  export writes `students-export` (2 rows in the log today).

## 6. Rate limiting

`limits.ts` implements fixed-window buckets on `campus_rate_limit`, used on the
registration and sign-in paths, and prunes rows older than a day. The
administrative actions are authenticated and audited but not rate limited; that
is acceptable for a small staff, and would need a bucket per action before any
public exposure.

## 7. Audit trail

`campus_audit_log` holds 71 rows. Top actions: `account-create` 21,
`data-fix` 5, `calendar-save` 3, `delegation-create` 3, `calendar-delete` 2,
`archive-create` 2, `session-online` 2, `settings-save` 2, `session-add` 2,
`archive-delete` 2, `students-export` 2, `national-id-reveal` 2. Writes go
through the edge function only, and no client has an INSERT or DELETE policy on
the table.

## 8. Findings

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| S1 | MFA is enrollable but nothing enforces a second factor, and a factor can be removed with the password alone | Medium | Open, decision C in the decisions register |
| S2 | The enforced CSP still allows `unsafe-inline` scripts; the nonce policy is Report-Only and has no collector | Low | Open, needs a decision on dynamic rendering |
| S3 | Administrative actions are not rate limited | Low | Accepted for a staff-only surface |
| S4 | A delegate's approval records the delegate's name on the session but not the delegation id | Low | Open, small follow-up |
| S5 | Vercel deployment stopped after `a06e810`; the deployed build is behind `main` | High for delivery, not for data | Blocked on Vercel access |

No finding allows a signed-in user to read data outside their role, to write
around the edge function, or to act on another department's schedule.
