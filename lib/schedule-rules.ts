// One source of truth for the scheduling limits that both the browser and the
// campus-api edge function enforce.
//
// The edge function is deployed on its own, so it cannot import this file; the
// numbers live there in `supabase/functions/campus-api/rules.ts`. The unit test
// in `tests/schedule-rules.test.ts` reads both files and fails if they drift, so
// the two copies can never silently disagree again.
//
// The session window is a college setting, not a constant: the owner asked for
// the system admin to set it (brief section 6, rule 3), starting at 08:00-22:00,
// which is the window the server has always enforced. It is stored on the
// schedule itself as `window`, so it travels with the timetable.
import { isHalfHourStep } from "./time";

export const SCHEDULE_RULES = {
  minStart: 8,
  maxEnd: 22,
} as const;

export type SessionWindow = { start: number; end: number };

export const DEFAULT_WINDOW: SessionWindow = { start: SCHEDULE_RULES.minStart, end: SCHEDULE_RULES.maxEnd };

// Reads the window a schedule carries, and falls back to the default when it is
// missing or unusable, so a bad value can never lock the whole timetable out.
export function resolveWindow(source?: { window?: Partial<SessionWindow> } | null): SessionWindow {
  const start = Number(source?.window?.start ?? DEFAULT_WINDOW.start);
  const end = Number(source?.window?.end ?? DEFAULT_WINDOW.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end <= start) return { ...DEFAULT_WINDOW };
  return { start, end };
}

export type TimeIssue = "not-half-hour" | "start-too-early" | "end-too-late" | "end-not-after-start";

export function checkSessionTime(start: number, end: number, window: SessionWindow = DEFAULT_WINDOW): TimeIssue | null {
  if (!isHalfHourStep(start) || !isHalfHourStep(end)) return "not-half-hour";
  if (start < window.start) return "start-too-early";
  if (end > window.end) return "end-too-late";
  if (end <= start) return "end-not-after-start";
  return null;
}

export function describeTimeIssue(issue: TimeIssue, window: SessionWindow = DEFAULT_WINDOW): string {
  switch (issue) {
    case "not-half-hour":
      return "الوقت بخطوات نصف ساعة (مثال 09:30)";
    case "start-too-early":
      return `أقرب بداية مسموحة ${window.start}:00`;
    case "end-too-late":
      return `آخر نهاية مسموحة ${window.end}:00`;
    case "end-not-after-start":
      return "وقت النهاية لازم يكون بعد وقت البداية";
  }
}
