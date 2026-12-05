import { describe, expect, it } from "vitest";
import { applyBulkPatch } from "@/lib/bulk-edit";
import type { Session } from "@/lib/types";

const base = (id: string, extra: Partial<Session> = {}): Session => ({ id, title: "مادة", course: "CS 1", departmentId: "ai", instructor: "منى", roomId: "A01", day: 0, start: 8, end: 9, type: "محاضرة", ...extra });
const sessions = [base("s1"), base("s2", { roomId: "A02" }), base("s3", { type: "معمل" })];

describe("bulk edit", () => {
  it("patches only the selected sessions", () => {
    const changed = applyBulkPatch(sessions, ["s1", "s2"], { roomId: "B05" });
    expect(changed.map((session) => session.id)).toEqual(["s1", "s2"]);
    expect(changed.every((session) => session.roomId === "B05")).toBe(true);
  });
  it("leaves untouched fields alone", () => {
    const [changed] = applyBulkPatch(sessions, ["s1"], { type: "معمل" });
    expect(changed.type).toBe("معمل");
    expect(changed.instructor).toBe("منى");
    expect(changed.roomId).toBe("A01");
  });
  it("drops sessions the patch would not change", () => {
    expect(applyBulkPatch(sessions, ["s1"], { roomId: "A01" })).toEqual([]);
    expect(applyBulkPatch(sessions, ["s1", "s2"], { roomId: "A01" }).map((session) => session.id)).toEqual(["s2"]);
    expect(applyBulkPatch(sessions, ["s1"], { instructor: "  منى  " })).toEqual([]);
  });
  it("ignores an empty patch", () => {
    expect(applyBulkPatch(sessions, ["s1", "s2", "s3"], { instructor: "   " })).toEqual([]);
  });
  it("trims the instructor and applies it to every selection", () => {
    const changed = applyBulkPatch(sessions, ["s1", "s3"], { instructor: "  كريم " });
    expect(changed).toHaveLength(2);
    expect(changed.every((session) => session.instructor === "كريم")).toBe(true);
  });
});
