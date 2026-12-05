// The steps the approvals screen offers, in the order the chain runs them.
//
// Publishing is the last step: it appears only for a role the chain lets publish
// (the general officer, schedule_coordinator) and only on a session the
// department head has already approved. The system admin publishes from
// /admin/review, a screen built for that single step.
import { transitionAllowed } from "@/lib/permissions";
import type { ScheduleRole, Stage, Transition } from "@/lib/permissions";

export type ReviewStep = { transition: Transition; label: string };

export const reviewSteps: ReviewStep[] = [
  { transition: "department_review", label: "مراجعة القسم" },
  { transition: "coordinator_review", label: "المراجعة العامة" },
  { transition: "approve", label: "اعتماد" },
  { transition: "publish", label: "نشر للطلاب" },
];

// The pass-through steps stay in the list because the rules decide who may take
// them: a department head or the system admin can move work past a review
// nobody acted on, and the same list drives every role's buttons.
export function reviewStepsFor(scope: { role: ScheduleRole; sameDepartment: boolean; coversYear: boolean }, status: Stage): ReviewStep[] {
  return reviewSteps.filter((step) => transitionAllowed(scope, step.transition, status).allowed);
}
