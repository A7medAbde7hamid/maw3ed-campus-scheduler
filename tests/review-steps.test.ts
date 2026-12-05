import { describe, expect, it } from "vitest";
import { reviewSteps, reviewStepsFor } from "@/lib/review-steps";

const inScope = { sameDepartment: true, coversYear: true };
const transitions = (role: "schedule_coordinator" | "department_head" | "department_officer" | "schedule_creator", status: "draft" | "submitted" | "department_reviewed" | "coordinator_reviewed" | "approved" | "published") =>
  reviewStepsFor({ role, ...inScope }, status).map((step) => step.transition);

describe("the approvals screen offers each role only the step it may take", () => {
  it("gives the general officer the publish step once the head has approved", () => {
    expect(transitions("schedule_coordinator", "approved")).toEqual(["publish"]);
  });

  it("keeps publishing away from the general officer before approval", () => {
    for (const status of ["draft", "submitted", "department_reviewed", "coordinator_reviewed"] as const) {
      expect(transitions("schedule_coordinator", status)).not.toContain("publish");
    }
  });

  it("keeps publishing away from the head, the department officer and the creator", () => {
    for (const role of ["department_head", "department_officer", "schedule_creator"] as const) {
      expect(transitions(role, "approved")).not.toContain("publish");
    }
  });

  it("gives each reviewer his own step", () => {
    expect(transitions("department_officer", "submitted")).toEqual(["department_review"]);
    expect(transitions("schedule_coordinator", "department_reviewed")).toEqual(["coordinator_review"]);
    expect(transitions("department_head", "coordinator_reviewed")).toEqual(["approve"]);
  });

  it("lets the head move work past a review nobody acted on", () => {
    expect(transitions("department_head", "submitted")).toEqual(["department_review"]);
    expect(transitions("department_head", "department_reviewed")).toEqual(["coordinator_review"]);
  });

  it("never offers a step on a session that is already published", () => {
    for (const role of ["schedule_coordinator", "department_head", "department_officer", "schedule_creator"] as const) {
      expect(transitions(role, "published")).toEqual([]);
    }
  });

  it("keeps the step order the chain runs in", () => {
    expect(reviewSteps.map((step) => step.transition)).toEqual(["department_review", "coordinator_review", "approve", "publish"]);
  });
});
