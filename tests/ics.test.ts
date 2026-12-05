import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIcs, cairoOffsetMinutes, type IcsSession } from "@/lib/ics";

const session = (over: Partial<IcsSession> = {}): IcsSession => ({
  id: "s1", title: "Databases", course: "CS 204", type: "محاضرة", day: 6, start: 9, end: 11, roomId: "A01", instructor: "Dr. Hassan", ...over,
});

const build = (sessions: IcsSession[]) => buildIcs(sessions, { anchor: "2026-11-28", calendarName: "جدول الاختبار" });

describe("Cairo offset matches the real timezone around the 2026 changes", () => {
  it("is +02:00 in winter", () => {
    expect(cairoOffsetMinutes(new Date("2026-01-15T10:00:00Z"))).toBe(120);
  });
  it("is +02:00 on the last day before daylight saving starts", () => {
    expect(cairoOffsetMinutes(new Date("2026-04-23T10:00:00Z"))).toBe(120);
  });
  it("is +03:00 from 24 April 2026", () => {
    expect(cairoOffsetMinutes(new Date("2026-04-24T10:00:00Z"))).toBe(180);
    expect(cairoOffsetMinutes(new Date("2026-07-15T10:00:00Z"))).toBe(180);
  });
  it("is +03:00 on the last day of daylight saving", () => {
    expect(cairoOffsetMinutes(new Date("2026-10-29T10:00:00Z"))).toBe(180);
  });
  it("is +02:00 again from 30 October 2026", () => {
    expect(cairoOffsetMinutes(new Date("2026-10-30T10:00:00Z"))).toBe(120);
    expect(cairoOffsetMinutes(new Date("2026-10-31T10:00:00Z"))).toBe(120);
  });
});

describe("exported calendar", () => {
  const ics = build([session()]);

  it("carries a real timezone definition with both offsets", () => {
    expect(ics).toContain("TZID:Africa/Cairo");
    expect(ics).toContain("TZOFFSETFROM:+0200");
    expect(ics).toContain("TZOFFSETTO:+0300");
    expect(ics).toContain("TZNAME:EEST");
    expect(ics).toContain("TZOFFSETFROM:+0300");
    expect(ics).toContain("TZOFFSETTO:+0200");
    expect(ics).toContain("TZNAME:EET");
  });

  it("describes the two yearly transitions instead of one fixed offset", () => {
    expect(ics).toContain("RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=-1FR");
    expect(ics).toContain("RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1FR");
    expect(ics).not.toContain("DTSTART:19700101T000000");
  });

  it("keeps the wall-clock time with the TZID so a weekly class does not drift", () => {
    expect(ics).toContain("DTSTART;TZID=Africa/Cairo:20261128T090000");
    expect(ics).toContain("DTEND;TZID=Africa/Cairo:20261128T110000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;COUNT=16");
  });

  it("puts a second-week class one week later and repeats it every other week", () => {
    const second = build([session({ week: 2 })]);
    expect(second).toContain("DTSTART;TZID=Africa/Cairo:20261205T090000");
    expect(second).toContain("RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=8");
  });

  it("maps every weekday onto the right date from the anchor", () => {
    // The anchor 2026-11-28 is a Saturday.
    const dates = [0, 1, 2, 3, 4, 5, 6].map((day) => {
      const content = build([session({ id: `d${day}`, day })]);
      return content.match(/DTSTART;TZID=Africa\/Cairo:(\d{8})T/)?.[1];
    });
    expect(dates).toEqual(["20261129", "20261130", "20261201", "20261202", "20261203", "20261204", "20261128"]);
  });

  it("escapes commas and semicolons in the title", () => {
    const escaped = build([session({ title: "Databases, part 2; lab" })]);
    expect(escaped).toContain("SUMMARY:Databases\\, part 2\\; lab");
  });
});

describe("the two copies of the calendar module", () => {
  it("are identical, so the admin app and the student portal export the same file", () => {
    const admin = readFileSync("lib/ics.ts", "utf8");
    const portal = readFileSync("apps/student-portal/lib/ics.ts", "utf8");
    expect(portal).toBe(admin);
  });
});
