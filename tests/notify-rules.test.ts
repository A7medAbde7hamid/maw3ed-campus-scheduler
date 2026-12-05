import { describe, expect, it } from "vitest";
import { NOTIFY_AUDIENCE, notificationFor, recipientsOf } from "../supabase/functions/campus-api/notify-rules";

const people = [
  { id: "admin", campus_role: "system_admin", department_id: null, active: true },
  { id: "coord", campus_role: "schedule_coordinator", department_id: null, active: true },
  { id: "head-ai", campus_role: "department_head", department_id: "ai", active: true },
  { id: "head-cs", campus_role: "department_head", department_id: "cs", active: true },
  { id: "creator-ai", campus_role: "schedule_creator", department_id: "ai", active: true },
  { id: "creator-off", campus_role: "schedule_creator", department_id: "ai", active: false },
];

describe("notification audience", () => {
  it("sends a submission to the same department's head only", () => {
    expect(recipientsOf(people, "submit", "ai", "creator-ai")).toEqual(["head-ai"]);
  });
  it("sends a department review to coordinators and admins", () => {
    expect(recipientsOf(people, "department_review", "ai", "head-ai").sort()).toEqual(["admin", "coord"]);
  });
  it("never notifies the person who acted", () => {
    expect(recipientsOf(people, "department_review", "ai", "coord")).toEqual(["admin"]);
  });
  it("skips inactive accounts", () => {
    expect(recipientsOf(people, "publish", "ai", "coord")).toEqual(["creator-ai"]);
  });
  it("knows every workflow step", () => {
    expect(Object.keys(NOTIFY_AUDIENCE).sort()).toEqual(["approve", "coordinator_review", "department_review", "publish", "return", "submit"]);
    expect(recipientsOf(people, "unknown-step", "ai", "coord")).toEqual([]);
  });
});

describe("notification text", () => {
  it("names the actor and the count", () => {
    expect(notificationFor("submit", 4, "أحمد")).toEqual({ title: "مواعيد بانتظار مراجعة القسم", body: "أحمد · 4 مواعيد" });
    expect(notificationFor("approve", 1, "منى").body).toBe("منى · موعد واحد");
  });
  it("carries the return note", () => {
    expect(notificationFor("return", 2, "منى", "تعارض في القاعة").body).toBe("منى أعاد 2 مواعيد للتعديل: تعارض في القاعة");
  });
});
