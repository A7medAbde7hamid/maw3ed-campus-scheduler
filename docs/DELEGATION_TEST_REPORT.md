# Approval delegation: test report

Tested on 2026-12-05 against the live project, with temporary accounts created
for the test and deleted afterwards. The schedule was never modified: it stayed
at version 35 with 259 sessions, and the profile count returned to 10.

## Setup

- `p2.head.*@maw3ed-demo.test`: `department_head` in `mechatronics` (a real
  department with no head and no sessions).
- `p2.officer.*@maw3ed-demo.test`: `department_officer` in `mechatronics`.
- `p2.officer.ai.*@maw3ed-demo.test`: `department_officer` in `ai`, used as the
  wrong-department delegate.
- Passwords were set by the admin account through `account-create`; the tokens
  were minted with the password grant.

## Results

| # | Check | Expected | Actual |
| --- | --- | --- | --- |
| 1 | Head delegates to a colleague in his department | created | `201`, row returned with id, range and delegate name |
| 2 | Active delegation appears in the interface | visible, active | `delegation-list` returned 1 row, `active: true`, `today: 2026-12-05` |
| 3 | Delegate opens the delegation list | refused | `403` "التفويض لرئيس القسم أو مسؤول النظام." |
| 4 | Delegate cancels someone else's delegation | refused | `403` "إلغاء التفويض لصاحبه أو لمسؤول النظام." |
| 5 | Head cancels | cancelled | `{cancelled: true}`, then the row reads `active: false` |
| 6 | Delegate from another department | refused | `400` "المفوَّض لازم يكون في نفس القسم." |
| 7 | Delegating to yourself | refused | `400` "لا يمكن تفويض نفسك." |
| 8 | Range longer than 120 days | refused | `400` "أقصى مدة للتفويض ١٢٠ يومًا." |
| 9 | Student as delegate | refused | `400` "لا يمكن تفويض الاعتماد لطالب." |
| 10 | Unknown email | refused | `404` "لا يوجد حساب بهذا البريد." |
| 11 | End date already past | refused | `400` "تاريخ النهاية مضى بالفعل." |
| 12 | Direct REST insert into `campus_delegations` with the delegate's own token | refused by RLS | `403`, code `42501`, "new row violates row-level security policy" |
| 13 | Direct REST select with the delegate's token | allowed, read only | `200` with rows; the policy is `campus_delegations_read` (SELECT) |
| 14 | Audit trail | rows for create and cancel | `campus_audit_log`: `delegation-create` (delegate name and range) and `delegation-cancel` (id) |

RLS is enabled on the table with a single read policy; there is no insert,
update or delete policy, so every write has to come from the edge function with
the service key.

## Verified by test, not by a live approval

Two checks cannot be exercised on the current data: that an **expired**
delegation is rejected, and that a delegate can perform **only** the approval.

All 259 sessions in the schedule are published. The transition handler checks the
stage before the role, so any live approve attempt returns "status does not allow
this step" and proves nothing about the delegation. Pushing a synthetic approval
through the college's real schedule was rejected as unsafe.

Both rules are covered instead by:

- `tests/delegation.test.ts` (5 tests): `delegationCovers` across a range
  including the start day, the end day, the day after the end, an inactive row,
  and `delegatedDepartments` filtering by department.
- `tests/permissions.test.ts`: the full role matrix run against both copies of
  the rules, including a delegate with and without `delegatedApprove`, and that
  every other transition still refuses the delegate.
- Code: `delegatedApprove` is computed only when `transition === "approve"`, only
  for a non-admin caller, only for rows with `delegate_id = authUser.id`,
  `active = true`, and a range covering today. No other transition reads it.

## Residual risk

- An approval performed by a delegate has never run in production, so the audit
  row written on that path (`session-approve` with the delegate's name) is
  unverified in the wild. The write itself is the same code path as a head's
  approval.
- The delegate's identity is recorded as the approver on the session; the
  delegation id is not stored on the session, so the record shows who approved
  but not on whose authority. Adding the delegation id to the audit row is a
  small, safe follow-up.
