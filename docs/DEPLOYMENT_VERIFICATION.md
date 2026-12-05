# Deployment verification

Checked on 2026-12-05 from the repository, the GitHub deployment records, and the
live site. Every line below is something that was actually read, not inferred.

## What is deployed

| Fact | Value | How it was checked |
| --- | --- | --- |
| Branch | `main` | `git log` |
| Repository HEAD | `64e1032` | `git log --oneline -1` |
| Last commit Vercel deployed | `a06e810` (10:54Z) | GitHub deployments API, Vercel bot |
| Production host | `maw3ed-campus-scheduler.vercel.app` | HTTP 200 on `/` |
| Serving build | older than `5fad117` | deployed JS chunk contains the delegation API call but no `admin/delegations` route or nav item |

Commits with **no** Vercel deployment record: `72a6353`, `5fad117`, `64e1032`.

## Route check

| Route | Status |
| --- | --- |
| `/` | 200 |
| `/admin/buildings` | 200 |
| `/admin/calendar` | 200 |
| `/admin/security` | 200 |
| `/admin/archive` | 200 |
| `/admin/reports` | 200 |
| `/admin/delegations` | **404** |

The 404 is the Next.js not-found page, not an authorization redirect: the route
is absent from the deployed build.

## What was ruled out

- **CI is not the cause.** `verify` is green on `5fad117` and on `64e1032`
  (`npm ci`, `typecheck`, `lint`, `test`, `build`).
- **The code is not the cause.** `app/admin/delegations/page.tsx` is on `main`
  (7,025 bytes) and `next build` produces the route locally.
- **A Vercel incident is not the cause.** vercel-status.com reports all systems
  operational and no incident today.
- **Not a missing webhook.** The repository has no hooks at all; Vercel deploys
  through its GitHub App.
- **Not a pinned alias.** The production host followed `6949504` → `1acda62` →
  `a06e810` earlier in the day, so the alias tracks production deployments.
- **Retriggering did not help.** Empty commit `64e1032` produced no deployment
  record either.

## Status: blocked on Vercel access

The failure is on Vercel's side, after `a06e810`. Reading build logs, project
settings, usage limits or the GitHub app connection needs the Vercel dashboard or
an access token. The Supabase management token cannot see Vercel, and the GitHub
token is refused on the installations endpoint (403, "Resource not accessible by
personal access token"), so the app installation cannot be inspected from here.

A vault request for a Vercel API token was created on 2026-12-05 and sent to the
product owner.

## Manual steps for the owner

1. Open the project's **Deployments** tab and look for builds for `72a6353`,
   `5fad117`, `64e1032`. If they are missing entirely, the Git integration
   stopped creating them; if they are there and failed, read the build log.
2. **Settings → Git**: confirm the repository is still connected and the
   production branch is `main`.
3. Look for a paused-project banner or a usage-limit notice (the Hobby plan caps
   deployments per day; 65 deployments were recorded for this project today).
4. If the GitHub app was disconnected or suspended, reconnect it, then redeploy
   the latest commit.
5. Alternatively, create a token under **Account Settings → Tokens** with access
   to the team that owns the project, and put it in the vault entry
   "Vercel API token". With it the agent can query deployments, read the build
   log, trigger a redeploy, and verify the result.

## Verification after the deploy succeeds

Do not record the deploy as verified until all of these hold:

1. The newest deployment's commit is `64e1032` (or later) and its status is
   `Ready`.
2. `/admin/delegations` returns 200 for a signed-in system admin and the screen
   renders the delegation list.
3. The same route redirects a student to `/login`.
4. The six routes in the table above still return 200.
5. The nav item "تفويض الاعتماد" appears in the admin sidebar.
