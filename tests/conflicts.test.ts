import { describe, expect, it } from "vitest";
import { duplicateOfSameGroup, findConflicts, findWarnings, maintenanceMatch, sameClass, timesOverlap, weeksOverlap } from "@/lib/conflicts";
import type { Room, Session } from "@/lib/types";

const room = (over: Partial<Room> = {}): Room => ({ id: "A01", name: "قاعة A01", building: "A", state: "available", ...over });

const session = (over: Partial<Session> = {}): Session => ({
  id: "s1", title: "Databases", course: "CS 204", departmentId: "ai", instructor: "Dr. Hassan",
  roomId: "A01", day: 6, start: 9, end: 11, type: "محاضرة", groupId: "ai-y1-g1", ...over,
});

const rooms = [room(), room({ id: "F102", name: "معمل F102", building: "F" })];

describe("time overlap", () => {
  it("treats a session ending at 11 and another starting at 11 as separate", () => {
    expect(timesOverlap(session({ start: 9, end: 11 }), session({ id: "s2", start: 11, end: 13 }))).toBe(false);
  });
  it("treats 9-11 and 10-12 as overlapping", () => {
    expect(timesOverlap(session({ start: 9, end: 11 }), session({ id: "s2", start: 10, end: 12 }))).toBe(true);
  });
  it("never overlaps across different days", () => {
    expect(timesOverlap(session({ day: 6 }), session({ id: "s2", day: 0 }))).toBe(false);
  });
  it("treats a session without a week as running every week", () => {
    expect(weeksOverlap(session({ week: undefined }), session({ id: "s2", week: 2 }))).toBe(true);
  });
  it("keeps week 1 and week 2 apart", () => {
    expect(timesOverlap(session({ week: 1 }), session({ id: "s2", week: 2 }))).toBe(false);
  });
});

describe("room conflicts", () => {
  it("reports a room already booked at the same time", () => {
    const existing = session({ id: "s2", title: "Networks", instructor: "Dr. Adel", groupId: "ai-y1-g2" });
    const found = findConflicts(session(), [existing], rooms);
    expect(found.map((c) => c.kind)).toContain("room");
    expect(found[0].message).toContain("Networks");
  });
  it("says nothing when the two sessions are in different rooms", () => {
    const existing = session({ id: "s2", roomId: "F102", instructor: "Dr. Adel", groupId: "ai-y1-g2" });
    expect(findConflicts(session(), [existing], rooms)).toEqual([]);
  });
  it("does not treat the session itself as a conflict", () => {
    const candidate = session({ id: "s1" });
    expect(findConflicts(candidate, [candidate], rooms)).toEqual([]);
  });
  it("does not crash on a room that is not in the room list", () => {
    expect(() => findConflicts(session({ roomId: "ZZ9" }), [], rooms)).not.toThrow();
    expect(findConflicts(session({ roomId: "ZZ9" }), [], rooms)).toEqual([]);
  });
});

describe("instructor conflicts", () => {
  it("reports the same instructor in two rooms at once", () => {
    const existing = session({ id: "s2", roomId: "F102", title: "Algorithms", groupId: "ai-y1-g2" });
    const found = findConflicts(session(), [existing], rooms);
    expect(found.map((c) => c.kind)).toContain("instructor");
  });
  it("ignores case and extra spaces in the instructor name", () => {
    const existing = session({ id: "s2", roomId: "F102", title: "Algorithms", instructor: "  dr.   hassan ", groupId: "ai-y1-g2" });
    expect(findConflicts(session(), [existing], rooms).map((c) => c.kind)).toContain("instructor");
  });
});

describe("group conflicts", () => {
  it("reports the same group having two classes at once", () => {
    const existing = session({ id: "s2", roomId: "F102", title: "Algorithms", instructor: "Dr. Adel" });
    expect(findConflicts(session(), [existing], rooms).map((c) => c.kind)).toContain("group");
  });
  it("does not report a group conflict for a different group", () => {
    const existing = session({ id: "s2", roomId: "F102", title: "Algorithms", instructor: "Dr. Adel", groupId: "ai-y1-g2" });
    expect(findConflicts(session(), [existing], rooms).map((c) => c.kind)).not.toContain("group");
  });
});

describe("maintenance", () => {
  const withMaintenance = [room({ maintenance: [{ id: "m1", startDate: "2026-11-28", endDate: "2026-12-05", reason: "أعمال كهرباء", recordedBy: "admin" }] })];

  it("blocks a session on a weekday inside the maintenance window", () => {
    // 2026-11-28 is a Saturday (day 6).
    const found = findConflicts(session({ day: 6 }), [], withMaintenance);
    expect(found.map((c) => c.kind)).toContain("maintenance");
  });
  it("blocks a session on a weekday inside the window even far from the first day", () => {
    // 2026-12-03 is a Thursday (day 4), inside 28 Nov - 5 Dec.
    const found = findConflicts(session({ day: 4 }), [], withMaintenance);
    expect(found.map((c) => c.kind)).toContain("maintenance");
  });
  it("does not block a weekday the window never covers", () => {
    // A one-day window on Saturday (2026-11-28) contains no other weekday.
    const singleDay = [room({ maintenance: [{ id: "m2", startDate: "2026-11-28", endDate: "2026-11-28", reason: "أعمال كهرباء", recordedBy: "admin" }] })];
    expect(findConflicts(session({ day: 1 }), [], singleDay)).toEqual([]);
    expect(findConflicts(session({ day: 6 }), [], singleDay).map((c) => c.kind)).toContain("maintenance");
  });
  it("blocks a room flagged as under maintenance with no records", () => {
    const flagged = [room({ state: "maintenance", note: "سقف متهالك" })];
    const found = findConflicts(session(), [], flagged);
    expect(found.map((c) => c.kind)).toContain("maintenance");
    expect(found[0].message).toContain("سقف متهالك");
  });
  it("reads maintenance dates the same way the server does, in UTC", () => {
    expect(maintenanceMatch({ startDate: "2026-11-28", endDate: "2026-11-28" }, 6)).toBe(true);
    expect(maintenanceMatch({ startDate: "2026-11-28", endDate: "2026-11-28" }, 5)).toBe(false);
    // A one-day window that crosses the April 2026 DST change still has one weekday.
    expect(maintenanceMatch({ startDate: "2026-04-24", endDate: "2026-04-24" }, 5)).toBe(true);
    expect(maintenanceMatch({ startDate: "2026-04-24", endDate: "2026-04-24" }, 6)).toBe(false);
  });
  it("ignores a reversed or unreadable window instead of blocking forever", () => {
    expect(maintenanceMatch({ startDate: "2026-12-05", endDate: "2026-11-28" }, 6)).toBe(false);
    expect(maintenanceMatch({ startDate: "", endDate: "" }, 6)).toBe(false);
  });
});

describe("duplicate classes", () => {
  it("accepts the same lecture listed for two different groups", () => {
    const shared = session({ id: "s2", groupId: "ai-y1-g2" });
    expect(sameClass(session(), shared)).toBe(true);
    expect(duplicateOfSameGroup(session(), shared)).toBe(false);
    expect(findConflicts(session(), [shared], rooms)).toEqual([]);
    expect(findWarnings(session(), [shared])).toEqual([]);
  });
  it("warns about the same class twice for the same group but never blocks the save", () => {
    const twice = session({ id: "s2" });
    expect(duplicateOfSameGroup(session(), twice)).toBe(true);
    // The owner's rule: groups are not fixed and a repeated class is a note, not a refusal.
    expect(findConflicts(session(), [twice], rooms)).toEqual([]);
    const warnings = findWarnings(session(), [twice]);
    expect(warnings.map((item) => item.kind)).toEqual(["duplicate"]);
    expect(warnings[0].message).toContain("مرتين");
  });
  it("lets two different classes run online at the same time", () => {
    const a = session({ id: "s1", roomId: "Online", title: "Databases" });
    const b = session({ id: "s2", roomId: "Online", title: "Networks", instructor: "Dr. Adel", groupId: "ai-y1-g2" });
    expect(findConflicts(a, [b], rooms).map((c) => c.kind)).not.toContain("room");
  });
  it("still reports a real room clash when the class is different", () => {
    const other = session({ id: "s2", title: "Networks", instructor: "Dr. Adel", groupId: "ai-y1-g2" });
    expect(duplicateOfSameGroup(session(), other)).toBe(false);
    expect(findConflicts(session(), [other], rooms).map((c) => c.kind)).toContain("room");
  });
});
