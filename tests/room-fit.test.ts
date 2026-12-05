import { describe, expect, it } from "vitest";
import { roomFitWarnings } from "@/lib/room-fit";
import type { Room } from "@/lib/types";

const lab: Room = { id: "A01", name: "معمل A01", building: "A", kind: "معمل", capacity: 30, state: "available" };
const hall: Room = { id: "A02", name: "قاعة A02", building: "A", kind: "قاعة", capacity: 120, state: "available" };
const unset: Room = { id: "A03", name: "A03", building: "A", state: "available" };

describe("room fit warnings", () => {
  it("warns when a lecture sits in a lab", () => {
    const warnings = roomFitWarnings({ type: "محاضرة", roomId: "A01" }, lab);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toContain("معمل A01");
  });
  it("warns when a lab sits in a lecture hall", () => {
    expect(roomFitWarnings({ type: "معمل", roomId: "A02" }, hall)).toHaveLength(1);
  });
  it("stays quiet when the pair matches", () => {
    expect(roomFitWarnings({ type: "معمل", roomId: "A01" }, lab)).toEqual([]);
    expect(roomFitWarnings({ type: "محاضرة", roomId: "A02" }, hall)).toEqual([]);
  });
  it("stays quiet when the room has no kind or does not exist", () => {
    expect(roomFitWarnings({ type: "معمل", roomId: "A03" }, unset)).toEqual([]);
    expect(roomFitWarnings({ type: "معمل", roomId: "Z99" }, undefined)).toEqual([]);
  });
  it("does not warn for sections", () => {
    expect(roomFitWarnings({ type: "سكشن", roomId: "A02" }, hall)).toEqual([]);
  });
});
