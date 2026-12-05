import { describe, expect, it } from "vitest";
import { emailAudience } from "../supabase/functions/campus-api/notify-rules";

const people = [
  { id: "head-a", email: "Head.A@College.edu", campus_role: "department_head", department_id: "ai", active: true, display_name: "رئيس قسم" },
  { id: "head-b", email: "head.b@college.edu", campus_role: "department_head", department_id: "is", active: true },
  { id: "coord", email: "coord@college.edu", campus_role: "schedule_coordinator", active: true },
  { id: "s1", email: "s1@college.edu", campus_role: "student", group_id: "ai-y2-g1", active: true },
  { id: "s2", email: "S1@College.edu", campus_role: "student", group_id: "ai-y2-g1", active: true },
  { id: "s3", email: "s3@college.edu", campus_role: "student", group_id: "ai-y2-g2", active: true },
  { id: "s4", email: "s4@college.edu", campus_role: "student", group_id: "ai-y2-g1", active: false },
  { id: "s5", email: "", campus_role: "student", group_id: "ai-y2-g1", active: true },
];

describe("emailAudience", () => {
  it("emails the students of the published groups, once per address", () => {
    const out = emailAudience(people, "publish", "ai", "actor", ["ai-y2-g1"]);
    expect(out.map((row) => row.email)).toEqual(["s1@college.edu"]);
  });
  it("emails the department head for a step whose audience is the head", () => {
    const out = emailAudience(people, "submit", "ai", "actor", []);
    expect(out.map((row) => row.email)).toEqual(["head.a@college.edu"]);
  });
  it("never emails an inactive account or an address twice", () => {
    const out = emailAudience(people, "publish", "ai", "actor", ["ai-y2-g1"]);
    expect(out.some((row) => row.email === "s4@college.edu")).toBe(false);
    expect(out.filter((row) => row.email === "s1@college.edu")).toHaveLength(1);
  });
  it("keeps other departments out of a department step", () => {
    const out = emailAudience(people, "submit", "ai", "actor", []);
    expect(out.map((row) => row.email)).toEqual(["head.a@college.edu"]);
  });
  it("does not email the person who performed the step", () => {
    const out = emailAudience(people, "publish", "ai", "head-a", ["ai-y2-g1"]);
    expect(out.some((row) => row.email === "head.a@college.edu")).toBe(false);
  });
  it("emails nobody for a step with no audience", () => {
    expect(emailAudience(people, "unknown-step", "ai", "actor", ["ai-y2-g1"])).toEqual([]);
  });
});
