# Changelog

Newest first. One entry per shipped change, with the commit subject.

## 2026-12-05 — phase 1 fixes

- `grid`: the timetable grid is drawn from the college's session window instead of
  a fixed 9-17 list. Seven live appointments ending at 18:00 were previously
  outside the visible grid. New `lib/grid.ts` holds the geometry and is unit
  tested.
- `published protection`: a save no longer sends a published appointment back to
  draft. `publish-guard.ts` keeps its published status, keeps the approver on the
  record, reports the affected appointments to the caller, and writes a
  `session-published-edit` audit row for each. The board asks for confirmation,
  listing exactly which published appointments the save will change.
- `students export`: CSV and PDF exports of full national IDs now require an
  explicit confirmation that says the file contains personal data and that the
  export is recorded.
- `docs`: architecture, database schema, canonical permission matrix,
  implementation roadmap, changelog and testing report added; `permissions.md`
  reduced to a pointer.
