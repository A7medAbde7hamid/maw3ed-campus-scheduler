# Two-step verification and email

Added on 2026-12-05 after the college's two decisions: real email for schedule
events, and two-step verification for administrators.

## 1. Email for schedule events

Where it runs: the edge function, after a schedule step saves. The step never
fails because of email, and the response reports `emailed` next to `notified`.

How it sends: Brevo's HTTP API (`https://api.brevo.com/v3/smtp/email`). Supabase
blocks the SMTP ports a function would need, so HTTP is the only route out. The
key is a function secret, never in the browser:

```
BREVO_API_KEY       required to send anything; without it the step sends no mail
MAIL_SENDER_EMAIL   defaults to the address already used for auth mail
MAIL_SENDER_NAME    defaults to "مَوعد"
```

Who receives what:

| Step | Recipients |
| --- | --- |
| submit | the department head of that department |
| department review, approve | the general coordinator and the system admin |
| publish | the schedule creator of the department **and the students of the groups the published sessions belong to** |
| return | the schedule creator of the department |

Rules the code enforces: one message per address, never the person who performed
the step, never an inactive account, students only for a publish and only for
their own group, at most 120 recipients per action, five sends at a time. A
provider failure is logged and counted, never thrown.

Volume: publishing one group is tens of messages. Publishing a whole college at
once is capped, and Brevo's free allowance (300 a day) would be spent by a single
whole-college publish, so a college-wide send needs a paid Brevo plan or a
scheduled digest. This is a limit to plan around, not a bug.

## 2. Two-step verification for administrators

Roles covered: system admin, department head, schedule coordinator, department
officer. Students are never asked.

Enrollment screen: `/admin/security` (QR code, then the six-digit code).

Enforcement, in two places:

- **At sign-in:** after the password, if the account has a verified authenticator
  the login screen asks for the code before it opens anything. An administrator
  who has no authenticator yet is sent to `/admin/security` to set one up.
- **On every privileged call:** the edge function reads the `aal` claim in the
  session token. Once the profile's `mfa_enrolled` flag is on, a session at `aal1`
  is refused with `mfaRequired`, so the gate is not a screen that can be skipped.

The flag is only set by a session that already passed the code, and it is stored
in `campus_profiles.mfa_enrolled` (default false for every existing account).

Safe rollout: nobody is locked out. Enforcement begins only after a person has
enrolled, so an administrator who has not set up the authenticator keeps working
and is only nudged to the setup screen.

Recovery when a phone is lost:

1. The person signs in with the password and, on the code screen, cannot continue.
   A system admin opens Supabase → Authentication → Users, finds the account and
   removes the TOTP factor; the account then signs in with the password and is sent
   back to `/admin/security` to enroll a new device.
2. `/admin/security` also has "إيقاف التحقق" for the signed-in account, which
   clears the flag through `mfa-state` and is audited (`mfa-enrolled`,
   `mfa-removed`).

Not covered by the flag: accounts created before today keep `mfa_enrolled = false`
until their owner enrolls, which is the intended order.

## 3. Read-only integration API

Dropped by the college on 2026-12-05. Not built, and not required in the current
scope. If it returns, it needs its own security review: scoped tokens, a read-only
role, and rate limits.
