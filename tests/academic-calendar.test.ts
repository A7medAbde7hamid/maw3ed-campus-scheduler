import { describe, expect, it } from "vitest";
import { dayConflicts, kindLabel, upcoming, weekOfDate } from "../lib/academic-calendar";
import type { Session } from "../lib/types";

const session = (over: Partial<Session>): Session => ({ id: "s1", title: "T", course: "C", departmentId: "ai", instructor: "I", roomId: "A01", day: 2, start: 9, end: 11, type: "محاضرة", ...over });

describe("academic calendar", () => {
  it("puts the anchor date in week 1 and the week after in week 2", () => {
    expect(weekOfDate("2026-11-28", "2026-11-28")).toBe(1);
    expect(weekOfDate("2026-12-05", "2026-11-28")).toBe(2);
    expect(weekOfDate("2026-12-12", "2026-11-28")).toBe(1);
  });

  it("finds the sessions a closed date would hit", () => {
    const sessions = [session({ id: "a", day: 2 }), session({ id: "b", day: 2, week: 1 }), session({ id: "c", day: 3 })];
    const result = dayConflicts(sessions, [{ day: "2026-12-01", kind: "holiday", label: "عطلة" }], "2026-11-28");
    expect(result).toHaveLength(1);
    expect(result[0].sessions.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("ignores a week-1 session on a week-2 date", () => {
    const sessions = [session({ id: "only-week-1", day: 2, week: 1 })];
    expect(dayConflicts(sessions, [{ day: "2026-12-08", kind: "closure", label: "إغلاق" }], "2026-11-28")).toHaveLength(0);
  });

  it("lists only the days still ahead", () => {
    const days = [{ day: "2026-12-01", kind: "holiday" as const, label: "أ" }, { day: "2026-12-20", kind: "exam" as const, label: "ب" }];
    expect(upcoming(days, "2026-12-05").map((day) => day.day)).toEqual(["2026-12-20"]);
  });

  it("labels each kind in Arabic", () => {
    expect(kindLabel("exam")).toBe("فترة امتحانات");
  });
});
