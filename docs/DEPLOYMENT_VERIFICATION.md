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

## Resolution, 2026-12-05 13:35 local

The 404 was a deployment problem, not a code problem, and it cleared itself once
Vercel resumed deploying.

| Fact | Value | How it was checked |
| --- | --- | --- |
| Vercel deployment after the stall | `87c7efd`, 11:28:31Z, state `success` | GitHub deployments API + deployment statuses |
| Commits pushed after that | `9869251` (13:31), `27207dc` (13:33) | `git log`; no deployment record yet at 13:35 |
| `/admin/delegations` | HTTP 200 | direct request to the production host |
| The page itself, signed in as system admin | renders the real screen: "تفويض الاعتماد · مسؤول النظام", the add-delegation form, "0 ساري · 0 إجمالًا · اليوم 2026-12-05" | cloud browser, screenshot `cloud-browser-20261205-113427.png` |
| Other admin routes | `/admin/buildings`, `/admin/calendar`, `/admin/security`, `/admin/archive`, `/admin/reports` all 200 | direct requests |

The route that was missing (`5fad117`) is in the build that deployed at 11:28Z.
Cause of the stall was never established from outside: the Vercel status page
showed no incident, the repository has no webhooks, and the GitHub token cannot
read the Vercel app installation (403, "Resource not accessible by personal
access token"). What is known is that a fresh push at 13:27 was picked up within
90 seconds, so the integration itself is intact.

A build identifier now exists so this cannot be ambiguous again: `GET /api/version`
returns the commit, the deployment id and the environment; the change log screen
shows the short commit in its header; and the `health` action of the edge function
returns a `build` marker (`2026-12-05.2` as deployed at 13:33Z, checked live).

## Root cause, 2026-12-05 14:18 local

The stall was found, and it is not a bug in the repository or the Vercel
integration: the Vercel Hobby plan **build rate limit** was exhausted.

| Fact | Value | How it was checked |
| --- | --- | --- |
| Commit status set by Vercel on `main` | `failure` | GitHub commit status API for the head commit |
| Both projects | `Vercel – maw3ed-campus-scheduler` and `Vercel – maw3ed-portal` | the two status contexts on the same commit |
| Description | "Deployment rate limited — retry in 24 hours." | the status body, created 11:52:52Z |
| Target | `vercel.com/...?upgradeToPro=build-rate-limit` | the status target URL |

So the first stall (10:54Z to 11:28Z) and the second one (from 13:39Z) are the
same cause: today's pushes used up the plan's daily build allowance. The build
that did succeed, `87c7efd`, is what the site serves now.

What this means:

- No commit will reach production until the limit clears, roughly 24 hours after
  11:52Z on 2026-12-05 (about 13:52 local on 2026-12-06), unless the project is
  upgraded to Pro.
- The way to avoid a repeat is fewer, batched pushes: every push costs a build,
  and empty "retrigger" commits cost one too. The empty commit `64e1032` spent a
  build and did not help.
- `/api/version` will answer once a build lands, and it will show the commit, so
  a deploy can be confirmed in one request from then on.

Manual step for the college, if the wait is not acceptable: upgrade the Vercel
project to Pro, or wait for the allowance to reset and then use **Redeploy** on
the newest commit in the Vercel dashboard.

## Update, 2026-12-05 17:18 local

The allowance came back within a couple of hours, not a day. A push at 14:18
deployed `f0f8bbb` (deployment `dpl_5TD6vaeLnRHqANqFRddhB6mMiPZZ`, production,
state success), and `/api/version` now answers with that commit.

Confirmed on that build: `/admin` redirects to `/admin/buildings` (200, no 404
page), `/admin/delegations` is 200, and the import screen reports an empty file
instead of staying silent. The lesson stands: batch the pushes, and do not spend
builds on empty retrigger commits.
