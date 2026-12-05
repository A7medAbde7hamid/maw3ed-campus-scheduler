// Session window enforced by the campus-api edge function.
//
// Kept in this folder because the function is deployed on its own and cannot
// import from the Next.js app. The browser copy lives in `lib/schedule-rules.ts`
// and `tests/schedule-rules.test.ts` fails if the two drift apart.
//
// OWNER DECISION PENDING (remediation brief, section 6 rule 3): the official
// window. 08:00-22:00 is what the server has enforced so far.
export const SCHEDULE_RULES = {
  minStart: 8,
  maxEnd: 22,
} as const;
