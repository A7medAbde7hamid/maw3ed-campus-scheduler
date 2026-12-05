// One source of truth for the scheduling limits that both the browser and the
// campus-api edge function enforce.
//
// The edge function is deployed on its own, so it cannot import this file; the
// numbers live there in `supabase/functions/campus-api/rules.ts`. The unit test
// in `tests/schedule-rules.test.ts` reads both files and fails if they drift, so
// the two copies can never silently disagree again.
//
// OWNER DECISION PENDING (brief section 6, rule 3): the official session window.
// Today's system of record is 08:00-22:00 (server). The import preview used to
// allow 07:00-20:00, which is why a "valid" preview could fail on save.
export const SCHEDULE_RULES = {
  minStart: 8,
  maxEnd: 22,
} as const;

export type TimeIssue = "not-integer" | "start-too-early" | "end-too-late" | "end-not-after-start";

export function checkSessionTime(start: number, end: number): TimeIssue | null {
  if (!Number.isInteger(start) || !Number.isInteger(end)) return "not-integer";
  if (start < SCHEDULE_RULES.minStart) return "start-too-early";
  if (end > SCHEDULE_RULES.maxEnd) return "end-too-late";
  if (end <= start) return "end-not-after-start";
  return null;
}

export function describeTimeIssue(issue: TimeIssue): string {
  switch (issue) {
    case "not-integer":
      return "الوقت لازم يكون ساعة كاملة (رقم صحيح)";
    case "start-too-early":
      return `أقرب بداية مسموحة ${SCHEDULE_RULES.minStart}:00`;
    case "end-too-late":
      return `آخر نهاية مسموحة ${SCHEDULE_RULES.maxEnd}:00`;
    case "end-not-after-start":
      return "وقت النهاية لازم يكون بعد وقت البداية";
  }
}
