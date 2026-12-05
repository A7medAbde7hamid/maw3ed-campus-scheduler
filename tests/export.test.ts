import { describe, expect, it } from "vitest";
import { buildXlsx, scheduleRows, toCsv } from "@/lib/export";
import type { ScheduleData } from "@/lib/types";

const schedule: Pick<ScheduleData, "sessions" | "rooms" | "groups" | "departments"> = {
  departments: [{ id: "ai", name: "الذكاء الاصطناعي", short: "AI", color: "#000" }],
  rooms: [{ id: "A01", name: "قاعة A01", building: "A", state: "available", capacity: 60 }],
  groups: [{ id: "g1", departmentId: "ai", year: 2, section: 1, label: "الفرقة الثانية · سكشن 1" }],
  sessions: [
    { id: "s2", title: "Java, الجزء الثاني", course: "CS 204", departmentId: "ai", instructor: "منى", roomId: "A01", day: 2, start: 9.5, end: 11, type: "محاضرة", groupId: "g1", status: "published" },
    { id: "s1", title: "قواعد البيانات", course: "CS 201", departmentId: "ai", instructor: "كريم", roomId: "A01", day: 0, start: 8, end: 9.5, type: "معمل", groupId: "g1", week: 1, status: "draft" },
  ],
};

describe("timetable export", () => {
  it("sorts by day and time and formats half hours", () => {
    const sheet = scheduleRows(schedule);
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.rows[0][0]).toBe("الأحد");
    expect(sheet.rows[0][1]).toBe("08:00");
    expect(sheet.rows[0][2]).toBe("09:30");
    expect(sheet.rows[1][1]).toBe("09:30");
    expect(sheet.rows[1][11]).toBe("كل أسبوع");
    expect(sheet.rows[0][12]).toBe("مسودة");
  });

  it("writes a BOM and escapes commas and quotes", () => {
    const csv = toCsv(scheduleRows(schedule));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Java, الجزء الثاني"');
    expect(csv.split("\r\n")[0]).toContain("اليوم");
  });

  it("builds a zip that carries the sheet", () => {
    const bytes = buildXlsx(scheduleRows(schedule));
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("xl/worksheets/sheet1.xml");
    expect(text).toContain("قواعد البيانات");
    expect(text).toContain('rightToLeft="1"');
    if (process.env.EXPORT_DUMP) require("node:fs").writeFileSync(process.env.EXPORT_DUMP, bytes);
  });
});
