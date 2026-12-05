# Security notes

Short, checkable notes for the decisions that are easy to get wrong later.

## Client IP (SEC-04)

`clientIp()` in `supabase/functions/campus-api/index.ts` trusts exactly two
headers, in this order:

1. `cf-connecting-ip` — set by Cloudflare, which sits in front of Supabase Edge
   Functions. Cloudflare replaces a client-supplied value, so it cannot be spoofed
   from the outside.
2. `sb-forwarded-for` — set by Supabase's own edge when Cloudflare's header is
   absent.

`x-forwarded-for` is deliberately ignored: anywhere without a rewriting proxy a
caller can set it freely. This was verified against the deployed function during
the audit by sending forged values; the rate limiter did not move.

The values are also shape-checked (`^[0-9a-fA-F:.]{3,45}$`) before use, and the
fallback is the literal `unknown`, so a missing header groups all such callers
into one bucket instead of exempting them.

## First administrator (SEC-01)

`INITIAL_ADMIN_EMAIL` is a secret on the `campus-api` function:

```bash
supabase secrets set INITIAL_ADMIN_EMAIL=owner@example.com
```

It is compared only on the server, in `bootstrap-admin` and `bootstrap-check`.
The browser asks `/api/bootstrap/check` for a yes/no answer; the address itself
never ships in the JavaScript bundle. If the secret is missing, nobody can create
the first administrator, which is the safe failure.

## National ID keys (SEC-03)

`NATIONAL_ID_KEY` is a base64 32-byte secret. New ciphertexts are written as
`v2:<iv>.<cipher>` with a key derived by HKDF (`maw3ed.national-id.v2`, separate
AES-GCM and HMAC keys). Values without the `v2:` prefix are still decrypted with
the original single-secret scheme, so every stored national ID keeps working.

`national_id_hash` deliberately stays on the original HMAC derivation: it is the
uniqueness index compared against rows written before the split, and moving it
would stop duplicate detection from matching existing rows until a backfill runs.
That backfill needs the decryption key and an approved migration; it has not been
done.

Do not rotate `NATIONAL_ID_KEY` until a verified recovery plan exists: the
ciphertexts are not recoverable without it.

## CORS (SEC-05)

The function answers browser calls only for the two official origins
(`maw3ed-campus-scheduler.vercel.app`, `maw3ed-student-portal.vercel.app`) plus
anything listed in the `EXTRA_ALLOWED_ORIGINS` secret (comma separated). Any
other origin gets no `access-control-allow-origin` header, so the browser blocks
the response even though the request reaches the function. Server-to-server
calls from the Next app send no Origin header and are unaffected.

## Content-Security-Policy (SEC-02)

The enforced policy still allows `'unsafe-inline'` for scripts. `middleware.ts`
issues a per-request nonce and sends a `Content-Security-Policy-Report-Only`
policy that uses it, so the mechanism exists and can be watched before anything
is enforced. Nothing is enforced by it today, and the enforced policy is
unchanged.

Two things block enforcement, and both are decisions rather than code:

1. A nonce only lands in the HTML of a route rendered per request. Every page here
   is prerendered at build time, so its scripts carry no nonce and would be
   reported as violations. Either the pages become dynamic (losing static
   caching) or the inline scripts are replaced with hashed files.
2. Reports need a collector endpoint. None is configured, so the header is inert.

Verified locally with `next start`: the enforced policy is sent as before, and the
Report-Only policy is sent with a fresh nonce on every request.
