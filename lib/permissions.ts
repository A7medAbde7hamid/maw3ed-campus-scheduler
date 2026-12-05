// The schedule chain's rules in one place: which stage a session may move to,
// who may move it, and which sessions a person may edit.
//
// The edge function keeps its own copy in supabase/functions/campus-api/permissions.ts
// because it runs on Deno and cannot import from here. tests/permissions.test.ts
// runs both copies against the same matrix, so they cannot drift apart.
//
// The chain (owner decision, 2026-12-05):
//   creator submits -> department officer reviews -> general officer reviews
//   -> head approves -> general officer or system admin publishes.

export type ScheduleRole =
  | "system_admin"
  | "department_head"
  | "schedule_coordinator"
  | "department_officer"
  | "schedule_creator"
  | "student";

export type Stage = "draft" | "submitted" | "department_reviewed" | "coordinator_reviewed" | "approved" | "published";

export type Transition = "submit" | "department_review" | "coordinator_review" | "approve" | "publish" | "return";

export const STAGES: Stage[] = ["draft", "submitted", "department_reviewed", "coordinator_reviewed", "approved", "published"];

export const TRANSITIONS: Transition[] = ["submit", "department_review", "coordinator_review", "approve", "publish", "return"];

export const ROLES: ScheduleRole[] = ["system_admin", "department_head", "schedule_coordinator", "department_officer", "schedule_creator", "student"];

// What the caller is asking about: their role, whether the session belongs to
// their department, and (for a creator) whether its year is one they cover.
export type Scope = {
  role: ScheduleRole; sameDepartment: boolean; coversYear: boolean;
  // Set by the server only when an active delegation puts this session's
  // department in the caller's hands for today. Never trusted from the client.
  delegatedApprove?: boolean;
};

export type Decision = { allowed: boolean; reason: string };

const yes: Decision = { allowed: true, reason: "" };
const no = (reason: string): Decision => ({ allowed: false, reason });

// The stage a transition starts from. "return" is allowed from any review stage
// and sends the session back to draft.
const FROM: Record<Transition, Stage[]> = {
  submit: ["draft"],
  department_review: ["submitted"],
  coordinator_review: ["department_reviewed"],
  approve: ["coordinator_reviewed"],
  publish: ["approved"],
  return: ["submitted", "department_reviewed", "coordinator_reviewed"],
};

export function transitionAllowed(scope: Scope, transition: Transition, status: Stage): Decision {
  if (!FROM[transition].includes(status)) return no("status-does-not-allow");
  const admin = scope.role === "system_admin";
  switch (transition) {
    case "submit":
      // Whoever may edit a session may send it for review: the creator for his
      // years, and the officers for their department. The admin for everything.
      if (admin) return yes;
      if (scope.role === "schedule_creator") return scope.sameDepartment && scope.coversYear ? yes : no("role-cannot-submit");
      if (scope.role === "department_officer" || scope.role === "schedule_coordinator") return scope.sameDepartment ? yes : no("role-cannot-submit");
      return no("role-cannot-submit");
    case "department_review":
      // The officer's step. Like the general officer's review it can be passed
      // through rather than stalling the schedule: the head of the same department
      // or the system admin may move the work past it.
      if (admin) return yes;
      if ((scope.role === "department_officer" || scope.role === "department_head") && scope.sameDepartment) return yes;
      return no("role-cannot-review-department");
    case "coordinator_review":
      // A step that can be passed through, not a gate that stalls the schedule:
      // if the general officer does not act, the head of the department or the
      // system admin can move the work past this stage.
      if (admin || scope.role === "schedule_coordinator") return yes;
      if (scope.role === "department_head" && scope.sameDepartment) return yes;
      return no("role-cannot-review-college");
    case "approve":
      if (admin) return yes;
      if (scope.role === "department_head" && scope.sameDepartment) return yes;
      // A head may hand the approve step to a colleague for a bounded period.
      if (scope.delegatedApprove) return yes;
      return no("role-cannot-approve");
    case "publish":
      if (admin || scope.role === "schedule_coordinator") return yes;
      return no("role-cannot-publish");
    case "return":
      if (admin) return yes;
      if (scope.role === "schedule_coordinator") return yes;
      if ((scope.role === "department_officer" || scope.role === "department_head") && scope.sameDepartment) return yes;
      return no("role-cannot-return");
  }
}

// Which sessions a person may create, edit or delete.
export function canEditSchedule(scope: Scope): Decision {
  if (scope.role === "system_admin") return yes;
  if (scope.role === "schedule_coordinator") return scope.sameDepartment ? yes : no("other-department");
  if (scope.role === "department_officer") return scope.sameDepartment ? yes : no("other-department");
  if (scope.role === "schedule_creator") {
    if (!scope.sameDepartment) return no("other-department");
    return scope.coversYear ? yes : no("other-year");
  }
  return no("role-cannot-edit");
}

// Who may change a creator's assigned years: the system admin, and the officer of
// the creator's own department.
export function canManageCreatorScope(scope: Scope): Decision {
  if (scope.role === "system_admin") return yes;
  return scope.role === "department_officer" && scope.sameDepartment ? yes : no("role-cannot-assign-years");
}

// The stage a session lands in after a successful transition.
export function stageAfter(transition: Transition): Stage {
  switch (transition) {
    case "submit": return "submitted";
    case "department_review": return "department_reviewed";
    case "coordinator_review": return "coordinator_reviewed";
    case "approve": return "approved";
    case "publish": return "published";
    case "return": return "draft";
  }
}
