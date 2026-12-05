import { describe, expect, it } from "vitest";
import { formatTime, isHalfHourStep, timeOptions } from "@/lib/time";
import { buildIcs } from "@/lib/ics";
import { checkSessionTime } from "@/lib/schedule-rules";

describe("time helpers", () => {
  it("formats decimal hours", () => {
    expect(formatTime(9)).toBe("09:00");
    expect(formatTime(9.5)).toBe("09:30");
    expect(formatTime(13.5)).toBe("13:30");
    expect(formatTime(8)).toBe("08:00");
  });
  it("accepts only 30-minute steps inside a day", () => {
    expect(isHalfHourStep(9)).toBe(true);
    expect(isHalfHourStep(9.5)).toBe(true);
    expect(isHalfHourStep(9.25)).toBe(false);
    expect(isHalfHourStep(24.5)).toBe(false);
    expect(isHalfHourStep("9")).toBe(false);
    expect(isHalfHourStep(Number.NaN)).toBe(false);
  });
  it("builds half-hour options for the window", () => {
    expect(timeOptions(8, 10)).toEqual([8, 8.5, 9, 9.5, 10]);
    expect(timeOptions(8, 8.5)).toEqual([8, 8.5]);
  });
});

describe("half-hour sessions", () => {
  it("passes the shared validator", () => {
    expect(checkSessionTime(9.5, 11)).toBeNull();
    expect(checkSessionTime(9, 10.5)).toBeNull();
  });
  it("still rejects a quarter hour", () => {
    expect(checkSessionTime(9.25, 11)).toBe("not-half-hour");
  });
  it("writes the right times into the calendar export", () => {
    const ics = buildIcs(
      [{ id: "s1", title: "قواعد البيانات", day: 0, start: 9.5, end: 11, roomId: "r1" }],
      { anchor: "2026-02-16", calendarName: "MAW3ED" },
    );
    expect(ics).toMatch(/DTSTART;TZID=Africa\/Cairo:\d{8}T093000/);
    expect(ics).toMatch(/DTEND;TZID=Africa\/Cairo:\d{8}T110000/);
  });
});
