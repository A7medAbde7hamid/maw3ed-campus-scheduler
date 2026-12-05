# College decisions register

Every item here is a decision the college owns. The system is built so that none
of them silently changes academic data, and none of them is guessed. Status as of
2026-12-05.

## A. Email notifications

| | |
| --- | --- |
| Current implementation | In-app notifications only. `campus_notifications` rows are written on each workflow step and the bell reads them. The only email the system sends is Supabase's own account-confirmation mail (`mailer.auth.resend`), used when an account is created or a confirmation is resent. No SMTP provider is configured and no notification email code exists. |
| Unresolved | Whether to send email at all, which events, who receives them, which SMTP identity, and how failures are handled. |
| Recommended default | Keep email off for launch. In-app notifications already cover the workflow. When approved: four events only (submitted, returned, approved, published), to the role that must act next, sent from a college mailbox, queued with retry, and never blocking the transition if mail fails. |
| Who approves | Product owner with college IT |
| Technical dependency | SMTP host, port, user, password and a verified From address in the edge function's secrets |
| Blocks production | No |

## B. Bulk invitations

| | |
| --- | --- |
| Current implementation | Single account creation by the system admin (`account-create`), student self-registration against the college roster (`student-register`), roster claim by code (`student-claim`), and a pending-registrations list for accounts created but not yet linked. |
| Unresolved | The approved source and format of a bulk list, who signs it off, and whether accounts may be created inactive in bulk. |
| Recommended default | A CSV supplied by the registrar with name, email, role, department and group; previewed row by row with the same validation as single creation; nothing activated until the person confirms the email. |
| Who approves | Registrar and academic affairs |
| Technical dependency | The list itself; no new infrastructure |
| Blocks production | No, single accounts work today |

## C. Administrative MFA

| | |
| --- | --- |
| Current implementation | `/admin/security` lets a system admin, schedule coordinator, department head or department officer enroll a TOTP factor, verify it, and remove it. The Supabase project already has TOTP enrollment and verification enabled. **Nothing enforces a second factor**: there is no AAL2 check in the app middleware or in the edge function. |
| Unresolved | Whether MFA becomes mandatory for the four staff roles, who may reset a lost factor, and whether recovery codes are required. |
| Recommended default | Enforce AAL2 for the four staff roles, require AAL2 to remove a factor (today a password alone is enough to unenroll, which defeats the control), and add admin-assisted reset. Do not enforce before the reset path exists, or a lost phone locks a coordinator out. |
| Who approves | College security owner |
| Technical dependency | Middleware AAL2 gate plus an AAL2 check in the edge function; a reset procedure |
| Blocks production | No, but MFA today is opt-in and reversible with a password |

## D. Lecturer and course catalog import

Preview only, nothing written. The extraction follows
`supabase/functions/campus-api/catalog-import.ts`: first occurrence wins, case
insensitive, "غير محدد" skipped, course code upper-cased, title required.

14 lecturers, all in department `ai`, with the number of sessions behind each:

| Lecturer | Sessions |
| --- | --- |
| Dr. Asmaa Al-Amin | 15 |
| Dr. Hussein Al-Sayed | 15 |
| Dr. Mahmoud Samy | 30 |
| Dr. Muhammed Salah | 30 |
| Dr. Sameh Mustafa | 15 |
| Dr. Simon Ezzat | 15 |
| Eng. Ahmed Amin | 18 |
| Eng. Dina | 9 |
| Eng. Marwa | 20 |
| Eng. Mohamed Ammar | 28 |
| Eng. Mohamed Amr | 23 |
| Eng. Mohamed Omar | 12 |
| Eng. Naglaa | 16 |
| Eng. Shahd Mohamed | 13 |

8 courses, all in department `ai`:

| Code | Title | Sessions |
| --- | --- | --- |
| AI APPLICATIONS | AI Applications | 43 |
| ARTIFICIAL INTELLIGENCE | Artificial Intelligence | 45 |
| DATA SCIENCE FUNDAMENTALS | Data Science Fundamentals | 41 |
| EXPERT SYSTEMS | Expert Systems | 42 |
| HISTORY OF TECHNOLOGY | History Of Technology | 15 |
| JAVA | Java | 43 |
| OCCUPATIONAL HEALTH AND SAFETY | Occupational Health and Safety | 15 |
| PRINCIPLES OF TECHNOLOGY | Principles of Technology | 15 |

| | |
| --- | --- |
| Unresolved | Whether these names and codes are the official ones, whether the two "Eng. Mohamed" variants are two people, and whether department `ai` is the right home for all of them. |
| Recommended default | Commit the import after the department head confirms the list. The import creates records only; it does not link any session, so a wrong record is deleted, not propagated. |
| Who approves | Head of the AI department |
| Technical dependency | None; `catalog-import` with `commit: true` |
| Blocks production | No |

## E. Multi-college support

Out of scope until formally approved. No tenant column, no per-college scoping,
no second college row exists. Adding it later is a schema change, not a rewrite.

## F. Vercel access

Deployment is stopped after `a06e810` and the newest three commits are not
deployed. See `docs/DEPLOYMENT_VERIFICATION.md`. Needs the owner's Vercel
dashboard or a token.

## G. Backup and recovery policy

The project has no daily backups listed and PITR is off
(`GET /v1/projects/{ref}/database/backups`: `pitr_enabled: false`,
`backups: []`). See `docs/BACKUP_RECOVERY_READINESS.md`.

| | |
| --- | --- |
| Unresolved | Whether the college buys PITR, accepts a manual export routine, or accepts the current risk. |
| Recommended default | Enable PITR on the Supabase project, and keep a weekly logical export of the schedule document as a second copy. |
| Who approves | Product owner (cost) |
| Blocks production | Yes for a college that intends to hold real student records |
