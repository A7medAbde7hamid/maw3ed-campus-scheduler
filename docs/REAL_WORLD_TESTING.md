# Real-world testing

2026-12-05, against the deployed application in the cloud browser, signed in as
the system admin. This document replaces the "Excel upload never exercised
through a real file input" limitation in the previous report.

## Excel import, through the real file input

Method: the deployed `/admin/import` page, a real `<input type=file>` filled
with generated workbooks, the page's own preview read back after each upload.
Nothing was committed: the last button ("استيراد … موعد كمسودة") was never
pressed, so no session was created and the schedule stayed at version 35 with
259 sessions.

| Case | File | Result |
| --- | --- | --- |
| Valid sheet, 2 rows | `valid2.xlsx` (11 columns, Arabic type values, one decimal start) | "2 صف صالح، 0 فيه خطأ" and the parsed rows appear in the text area |
| Bad rows, 5 classes | `bad2.xlsx` | "0 صف صالح، 5 فيه خطأ" with one message per row: end before start, unknown room, unknown group for the department, missing course title, invalid day |
| Header only | `empty2.xlsx` | no preview and **no message at all** (finding E1) |
| Not a spreadsheet | `notasheet.txt` | parsed as CSV text, one error row listing the missing columns; no crash |
| Type filter | `accept=".csv,text/csv,.xlsx,…"` on the input | present, so the file picker filters; a renamed text file still reaches the parser and fails cleanly |
| Encoding pitfall | `valid.xlsx` produced by LibreOffice's CSV import | the app rejected both rows on the `type` column, because LibreOffice wrote the Arabic text as Latin-1 mojibake inside the workbook. The reader read the file faithfully; the fixture was wrong. Worth telling the college: export the sheet as UTF-8 |

The successful run also shows the reader handling what real spreadsheets contain:
shared strings, numeric cells, a missing trailing cell, and inline strings.

Findings:

- **E1 (low):** a header-only sheet gives no feedback. The page should say
  "الملف لا يحتوي على صفوف" instead of staying silent.
- **E2 (low):** the error message for a wrong `type` value does not say what was
  read, only what is allowed. Adding the offending value would shorten the fix
  loop for the coordinator.

## Student portal

Verified earlier in the same implementation cycle: sign-in with a student
account, the published timetable rendering 13 sessions, the current day
highlighted, and the month view with sessions distributed by week anchor.

Not yet exercised, and listed here so it is not mistaken for done:

- week switching end to end,
- a cancelled appointment disappearing,
- a published change reaching the portal,
- notification behaviour for a student,
- unauthorized access (student opening an admin route, and the API with no
  token),
- mobile layout of the portal itself.

## Published schedule integrity (create → submit → approve → publish → portal)

Not run against production. Every step from submit to publish changes the
document students see, and the brief forbids changing published schedules during
testing. The chain itself is covered by `tests/permissions.test.ts` (stage and
role for every transition) and by `publish-guard.ts` tests, and the archive
restore path has been exercised live.

To run it safely the college needs one of:

- a staging project with a copy of the schedule, or
- an approved maintenance window in which a test session may be created,
  published, checked in the portal, then removed (the archive snapshot taken
  first makes it reversible).

## Mobile testing

Only browser viewport simulation was performed. Headless Chrome enforces a
minimum window width of about 485 px, so 485 px is the narrowest width actually
measured; 390 px was not measured, and no physical device was used.

Measured at 485 px after the two layout fixes: document `scrollWidth` equals the
viewport width and no element sits outside the edge. The delegation section on
the approvals page was rendered at desktop width only.

## What remains for the next pass

1. Student portal matrix above, with the demo student account.
2. Mobile pass at 390 px with a real device or a device-emulation session.
3. The published-schedule workflow, once staging or a window exists.

## Student self-registration, end to end (2026-12-05 18:25 local)

Run against production with the college's approval, on a temporary code so no
real student's row was touched, and removed afterwards.

| Step | Result |
| --- | --- |
| Insert a temporary registry row `9999999` (department `ai`, group `ai-y2-g1`) | created; registry count 584 |
| `student-register` with that code, a typed name, a test address, a password and a valid 14-digit national ID | `{"created":true,"confirmationSent":true}` |
| Sign in with those credentials before confirming the email | refused: `400 email_not_confirmed` — the account cannot be used until the address is confirmed |
| Register a second time with the same code | refused with the same generic message a wrong code gets, so nothing hints whether a code exists |
| Rows created | profile with the **roster** name (`طالب تجربة مؤقت`), not the typed one; role `student`; department and group taken from the registry row; `claimed_by` points at the new user; national ID stored encrypted |
| Cleanup | auth user deleted, temporary registry row deleted |
| After cleanup | registry back to 583 codes, 1 claimed (the pre-existing one), no profile and no auth user left with the test address |

Found and fixed while testing: `national_id_last4` was left empty at
registration, so a self-registered student showed a blank last-4 in the admin
list until the backfill ran. Registration now writes it (`build 2026-12-05.5`).

Not covered: whether the confirmation message actually lands in an inbox. The
function reports `confirmationSent: true`, which means Supabase accepted it for
delivery through the Brevo SMTP already configured on the project; the test
address was a placeholder and was never opened.
