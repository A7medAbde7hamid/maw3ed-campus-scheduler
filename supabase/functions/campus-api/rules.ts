// Session window enforced by the campus-api edge function.
//
// Kept in this folder because the function is deployed on its own and cannot
// import from the Next.js app. The browser copy lives in `lib/schedule-rules.ts`
// and `tests/schedule-rules.test.ts` fails if the two drift apart.
//
// The window itself is a college setting stored on the schedule (`window`), set
// by the system admin; these numbers are the default and the fallback, and they
// are the window the server has always enforced.
export const SCHEDULE_RULES = {
  minStart: 8,
  maxEnd: 22,
} as const;

export const DEFAULT_WINDOW = { start: SCHEDULE_RULES.minStart, end: SCHEDULE_RULES.maxEnd };

// Never trust the stored value: a missing or broken window falls back to the
// default instead of locking the whole timetable out of validation.
export function resolveWindow(source?: { window?: { start?: number; end?: number } } | null) {
  const start = Number(source?.window?.start ?? DEFAULT_WINDOW.start);
  const end = Number(source?.window?.end ?? DEFAULT_WINDOW.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end <= start) return { ...DEFAULT_WINDOW };
  return { start, end };
}
