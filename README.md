# مَوعد | Maw3ed Campus Scheduler

A responsive Arabic-first workspace for coordinators at Helwan International Technological College (كلية حلوان التكنولوجية الدولية). It provides a shared weekly timetable, room availability and maintenance tracking, conflict checks before a class is added, and a publish gate that blocks schedules with room conflicts.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The app uses its included demo dataset when MongoDB is not configured. The demo sessions are sample data for presentation and should be replaced with verified university schedules before operational use.

The `/login` page includes a demo entry for previews. This is a browser-only demo session, not production authentication. Connect the college's identity provider or provision a secure account system before operational use.

## MongoDB persistence

Copy `.env.example` to `.env.local` and set `MONGODB_URI` and optionally `MONGODB_DB`. The API uses a single `schedules` collection and the `current` document. GET `/api/schedule` returns the demo dataset when MongoDB is not set. PUT `/api/schedule` persists updates when configured. `/api/health` reports the active storage mode.

## Features

- Seven sample departments and 17 sample sessions
- Weekly timetable with department filtering and a searchable schedule table
- Room overlap checks with interval-aware time comparisons
- Maintenance state prevents bookings for unavailable rooms
- Schedule publication is blocked while room conflicts remain
- JSON schedule export
- RTL Arabic interface with compact tablet and mobile layouts

## Stack

Next.js App Router, React, TypeScript, CSS, Node.js route handlers, MongoDB driver.

## Deploy

Deploy the repository to Vercel. Add `MONGODB_URI` and `MONGODB_DB` to the project environment to share edits across users. Without a database connection, the app remains a demo and edits stay in browser memory until the page reloads.
