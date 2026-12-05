import { describe, expect, it } from "vitest";
import * as web from "@/lib/permissions";
import * as edge from "../supabase/functions/campus-api/permissions";

const roles = web.ROLES;
const scopes = [
  { sameDepartment: true, coversYear: true }, { sameDepartment: true, coversYear: false },
  { sameDepartment: false, coversYear: true }, { sameDepartment: false, coversYear: false },
  // A delegated approver, and one whose delegation does not cover this department.
  { sameDepartment: false, coversYear: false, delegatedApprove: true },
  { sameDepartment: true, coversYear: true, delegatedApprove: true },
];

describe("the two copies of the chain rules agree", () => {
  it("decides every role, transition, stage and scope the same way", () => {
    const differences: string[] = [];
    for (const role of roles) {
      for (const scope of scopes) {
        const input = { role, ...scope };
        for (const transition of web.TRANSITIONS) {
          for (const status of web.STAGES) {
            const a = web.transitionAllowed(input, transition, status);
            const b = edge.transitionAllowed(input, transition, status);
            if (a.allowed !== b.allowed || a.reason !== b.reason) differences.push(`${role}/${transition}/${status}/${JSON.stringify(scope)}: web=${JSON.stringify(a)} edge=${JSON.stringify(b)}`);
          }
        }
        const editA = web.canEditSchedule(input), editB = edge.canEditSchedule(input);
        if (editA.allowed !== editB.allowed) differences.push(`edit ${role} ${JSON.stringify(scope)}`);
        const scopeA = web.canManageCreatorScope(input), scopeB = edge.canManageCreatorScope(input);
        if (scopeA.allowed !== scopeB.allowed) differences.push(`scope ${role} ${JSON.stringify(scope)}`);
      }
    }
    expect(differences).toEqual([]);
  });
});

const scope = (role: web.ScheduleRole, over: Partial<web.Scope> = {}): web.Scope => ({ role, sameDepartment: true, coversYear: true, ...over });

describe("the chain itself", () => {
  it("walks from draft to published one stage at a time", () => {
    expect(web.transitionAllowed(scope("schedule_creator"), "submit", "draft").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_officer"), "department_review", "submitted").allowed).toBe(true);
    expect(web.transitionAllowed(scope("schedule_coordinator"), "coordinator_review", "department_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head"), "approve", "coordinator_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("schedule_coordinator"), "publish", "approved").allowed).toBe(true);
  });
  it("lets a delegate approve, and only with the delegation", () => {
    expect(web.transitionAllowed(scope("department_officer", { delegatedApprove: true }), "approve", "coordinator_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_officer"), "approve", "coordinator_reviewed").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_creator", { delegatedApprove: true }), "approve", "coordinator_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("schedule_coordinator", { delegatedApprove: true }), "approve", "draft").allowed).toBe(false);
  });
  it("refuses every step that skips a stage", () => {
    expect(web.transitionAllowed(scope("department_head"), "approve", "submitted").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_coordinator"), "publish", "coordinator_reviewed").allowed).toBe(false);
    expect(web.transitionAllowed(scope("system_admin"), "publish", "submitted").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_creator"), "submit", "submitted").allowed).toBe(false);
  });
  it("never lets a creator, officer or head publish", () => {
    for (const role of ["schedule_creator", "department_officer", "department_head"] as web.ScheduleRole[]) {
      expect(web.transitionAllowed(scope(role), "publish", "approved").allowed).toBe(false);
    }
    expect(web.transitionAllowed(scope("system_admin"), "publish", "approved").allowed).toBe(true);
  });
  it("lets an officer of the department, the head or the admin submit", () => {
    expect(web.transitionAllowed(scope("schedule_coordinator"), "submit", "draft").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_officer"), "submit", "draft").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head"), "submit", "draft").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_creator", { coversYear: false }), "submit", "draft").allowed).toBe(false);
  });
  it("lets the head or the admin pass the department officer's review when nobody acts", () => {
    expect(web.transitionAllowed(scope("department_head"), "department_review", "submitted").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head", { sameDepartment: false }), "department_review", "submitted").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_coordinator"), "department_review", "submitted").allowed).toBe(false);
  });
  it("lets the head or the admin pass the general officer's review when nobody acts", () => {
    expect(web.transitionAllowed(scope("department_head"), "coordinator_review", "department_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head", { sameDepartment: false }), "coordinator_review", "department_reviewed").allowed).toBe(false);
    expect(web.transitionAllowed(scope("system_admin"), "coordinator_review", "department_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_officer"), "coordinator_review", "department_reviewed").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_creator"), "coordinator_review", "department_reviewed").allowed).toBe(false);
  });
  it("keeps a reviewer inside his own department", () => {
    expect(web.transitionAllowed(scope("department_officer", { sameDepartment: false }), "department_review", "submitted").allowed).toBe(false);
    expect(web.transitionAllowed(scope("department_head", { sameDepartment: false }), "approve", "coordinator_reviewed").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_coordinator", { sameDepartment: false }), "coordinator_review", "department_reviewed").allowed).toBe(true);
  });
  it("lets the reviewers send work back, and only from a review stage", () => {
    expect(web.transitionAllowed(scope("department_officer"), "return", "submitted").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head"), "return", "coordinator_reviewed").allowed).toBe(true);
    expect(web.transitionAllowed(scope("department_head"), "return", "draft").allowed).toBe(false);
    expect(web.transitionAllowed(scope("schedule_creator"), "return", "submitted").allowed).toBe(false);
  });
});

describe("who may edit", () => {
  it("gives a creator only his own years", () => {
    expect(web.canEditSchedule(scope("schedule_creator")).allowed).toBe(true);
    expect(web.canEditSchedule(scope("schedule_creator", { coversYear: false })).reason).toBe("other-year");
    expect(web.canEditSchedule(scope("schedule_creator", { sameDepartment: false })).reason).toBe("other-department");
  });
  it("gives the department officer the whole department, not another one", () => {
    expect(web.canEditSchedule(scope("department_officer", { coversYear: false })).allowed).toBe(true);
    expect(web.canEditSchedule(scope("department_officer", { sameDepartment: false })).allowed).toBe(false);
  });
  it("keeps the head and the student out of editing", () => {
    expect(web.canEditSchedule(scope("department_head")).allowed).toBe(false);
    expect(web.canEditSchedule(scope("student")).allowed).toBe(false);
  });
  it("lets the officer assign his creators' years, and nobody else", () => {
    expect(web.canManageCreatorScope(scope("department_officer")).allowed).toBe(true);
    expect(web.canManageCreatorScope(scope("department_officer", { sameDepartment: false })).allowed).toBe(false);
    expect(web.canManageCreatorScope(scope("schedule_coordinator")).allowed).toBe(false);
    expect(web.canManageCreatorScope(scope("system_admin")).allowed).toBe(true);
  });
});
