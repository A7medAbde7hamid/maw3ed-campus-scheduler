# Maw3ed: presentation and code walkthrough outline

## Deck (8 slides, 5-7 min)
1. Title: Maw3ed, smart campus scheduler, HITU. Name, supervisor.
2. Problem: manual timetables, room clashes, students asking for schedules in WhatsApp groups.
3. Solution: one system, three roles plus student portal, conflicts blocked before publishing.
4. Workflow: coordinator drafts > department head approves > system admin publishes > students see their group.
5. Conflict engine: 4 checks (room, maintenance, instructor, group) with one example each.
6. Architecture: Next.js admin, student PWA, Supabase (Auth, Postgres RLS, edge function), Vercel. Draw boxes.
7. Live demo (or recorded backup): create clashing session, see the block, approve, publish, open student portal.
8. Limits and next steps: demo data, capacity checks, import from Excel, notifications.

## Code walkthrough (3 min, show only these)
- lib/conflicts.ts: whole file. Explain timesOverlap and the three loops.
- supabase/functions/campus-api/index.ts: findIssues and the role check at the top of handler. Say: server re-validates, never trusts the browser.
- supabase/migrations/..._schema.sql: RLS lines. Say: no direct table access for anon or authenticated.
Likely doctor questions: why check on the server too, what about two groups sharing a lecture, how do you stop a student seeing another group.
