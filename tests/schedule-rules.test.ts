import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_WINDOW, SCHEDULE_RULES, checkSessionTime, describeTimeIssue, resolveWindow } from "@/lib/schedule-rules";

describe("session window", () => {
  it("accepts a session inside the window", () => {
    expect(checkSessionTime(8, 10)).toBeNull();
    expect(checkSessionTime(20, 22)).toBeNull();
  });
  it("rejects a start before the window", () => {
    expect(checkSessionTime(7, 9)).toBe("start-too-early");
  });
  it("rejects an end after the window", () => {
    expect(checkSessionTime(21, 23)).toBe("end-too-late");
  });
  it("rejects an end that is not after the start", () => {
    expect(checkSessionTime(10, 10)).toBe("end-not-after-start");
    expect(checkSessionTime(11, 9)).toBe("end-not-after-start");
  });
  it("rejects half hours, which the grid cannot place", () => {
    expect(checkSessionTime(9.5, 11)).toBeNull();
    expect(checkSessionTime(9.25, 11)).toBe("not-half-hour");
  });
  it("explains the limit in Arabic", () => {
    expect(describeTimeIssue("start-too-early")).toContain(String(SCHEDULE_RULES.minStart));
    expect(describeTimeIssue("end-too-late")).toContain(String(SCHEDULE_RULES.maxEnd));
  });
});

describe("frontend and edge function agree", () => {
  it("declares the same window in supabase/functions/campus-api/rules.ts", () => {
    const source = readFileSync("supabase/functions/campus-api/rules.ts", "utf8");
    const minStart = Number(source.match(/minStart:\s*(\d+)/)?.[1]);
    const maxEnd = Number(source.match(/maxEnd:\s*(\d+)/)?.[1]);
    expect({ minStart, maxEnd }).toEqual({ minStart: SCHEDULE_RULES.minStart, maxEnd: SCHEDULE_RULES.maxEnd });
  });

  it("is the window the edge function actually applies when saving", () => {
    // Read every source file of the function, not one fixed path: the guard must
    // follow the code when it moves between modules (CODE-01 split it out of
    // index.ts, and this test is what catches it going missing).
    const dir = "supabase/functions/campus-api";
    const source = readdirSync(dir).filter((file) => file.endsWith(".ts")).map((file) => readFileSync(`${dir}/${file}`, "utf8")).join("\n");
    expect(source).toContain("const window = resolveWindow(payload)");
    expect(source).toContain("session.start < window.start");
    expect(source).toContain("session.end > window.end");
  });
});

describe("the window is a college setting", () => {
  it("falls back to 08:00-22:00 when the schedule has no usable window", () => {
    expect(resolveWindow(undefined)).toEqual({ start: 8, end: 22 });
    expect(resolveWindow({})).toEqual({ start: 8, end: 22 });
    expect(resolveWindow({ window: { start: 10, end: 4 } })).toEqual({ start: 8, end: 22 });
    expect(resolveWindow({ window: { start: 7, end: 25 } })).toEqual({ start: 8, end: 22 });
    expect(DEFAULT_WINDOW).toEqual({ start: SCHEDULE_RULES.minStart, end: SCHEDULE_RULES.maxEnd });
  });
  it("enforces the window the admin set", () => {
    const window = resolveWindow({ window: { start: 9, end: 18 } });
    expect(checkSessionTime(9, 11, window)).toBeNull();
    expect(checkSessionTime(8, 10, window)).toBe("start-too-early");
    expect(checkSessionTime(17, 19, window)).toBe("end-too-late");
    expect(describeTimeIssue("start-too-early", window)).toContain("9:00");
  });
});
