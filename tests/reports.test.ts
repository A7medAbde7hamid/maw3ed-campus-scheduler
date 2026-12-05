import { describe, expect, it } from "vitest";
import { approvalFunnel, lecturerLoad, roomUtilisation, totals } from "@/lib/reports";
import type { Room, Session } from "@/lib/types";

const rooms: Room[] = [
  { id: "A01", name: "قاعة A01", building: "A", state: "available" },
  { id: "A02", name: "قاعة A02", building: "A", state: "available" },
];
const s = (id: string, extra: Partial<Session>): Session => ({ id, title: "م", course: "C", departmentId: "ai", instructor: "منى", roomId: "A01", day: 0, start: 8, end: 10, type: "محاضرة", ...extra });
const sessions = [s("s1", {}), s("s2", { start: 9.5, end: 11, roomId: "A01" }), s("s3", { roomId: "A02", instructor: "كريم", status: "published" })];

describe("reports", () => {
  it("adds booked hours per room and sorts busiest first", () => {
    const [first, second] = roomUtilisation(sessions, rooms, { start: 8, end: 22 });
    expect(first.id).toBe("A01");
    expect(first.hours).toBe(3.5);
    expect(second.hours).toBe(2);
    expect(first.share).toBe(25);
  });
  it("counts teaching hours per lecturer", () => {
    const load = lecturerLoad(sessions);
    expect(load[0]).toEqual({ instructor: "منى", hours: 3.5, sessions: 2 });
    expect(load[1]).toEqual({ instructor: "كريم", hours: 2, sessions: 1 });
  });
  it("buckets sessions by approval stage", () => {
    const funnel = approvalFunnel(sessions);
    expect(funnel.find((stage) => stage.stage === "draft")?.count).toBe(2);
    expect(funnel.find((stage) => stage.stage === "published")?.count).toBe(1);
  });
  it("reports totals", () => {
    expect(totals(sessions, rooms, { start: 8, end: 22 })).toEqual({ sessions: 3, hours: 5.5, rooms: 2, utilisation: 19.6 });
  });
});
