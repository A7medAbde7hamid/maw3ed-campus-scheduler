import { describe, expect, it } from "vitest";
import { CSV_TEMPLATE, parseCsv, parseImportCsv } from "@/lib/csv-import";
import type { ScheduleData, Session } from "@/lib/types";

const data: ScheduleData = {
  departments: [
    { id: "ai", name: "الذكاء الاصطناعي", short: "AI", color: "#0f766e" },
    { id: "cs", name: "علوم الحاسب", short: "CS", color: "#1d4ed8" },
  ],
  rooms: [
    { id: "A01", name: "قاعة A01", building: "A", state: "available" },
    { id: "F102", name: "معمل F102", building: "F", state: "available" },
  ],
  groups: [
    { id: "ai-y1-g1", departmentId: "ai", year: 1, section: 1, label: "AI Y1 · م1" },
    { id: "ai-y1-g2", departmentId: "ai", year: 1, section: 2, label: "AI Y1 · م2" },
    { id: "cs-y1-g1", departmentId: "cs", year: 1, section: 1, label: "CS Y1 · م1" },
  ],
  sessions: [],
  semester: "الفصل الأول",
};

const header = "title,course,instructor,departmentId,groupId,roomId,day,start,end,type,week";
const row = (over: Partial<Record<string, string>> = {}) => {
  const base: Record<string, string> = { title: "Databases", course: "CS 204", instructor: "Dr. Hassan", departmentId: "ai", groupId: "ai-y1-g1", roomId: "A01", day: "sat", start: "9", end: "11", type: "محاضرة", week: "" };
  const merged = { ...base, ...over };
  return [merged.title, merged.course, merged.instructor, merged.departmentId, merged.groupId, merged.roomId, merged.day, merged.start, merged.end, merged.type, merged.week].join(",");
};
const parse = (rows: string[], existing: Session[] = []) => parseImportCsv([header, ...rows].join("\n"), { ...data, sessions: existing }, "t");

describe("csv parsing", () => {
  it("reads quoted cells containing commas and doubled quotes", () => {
    const rows = parseCsv('a,"b,c","say ""hi"""\n1,2,3\n');
    expect(rows).toEqual([["a", "b,c", 'say "hi"'], ["1", "2", "3"]]);
  });
  it("handles CRLF line endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("ignores blank lines", () => {
    expect(parseCsv("a,b\n\n1,2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("ships a template that parses without errors", () => {
    // The template names the group ai-y2-g1, so the fixture needs that group.
    const templateData: ScheduleData = { ...data, groups: [...data.groups, { id: "ai-y2-g1", departmentId: "ai", year: 2, section: 1, label: "AI Y2 · م1" }] };
    const result = parseImportCsv(CSV_TEMPLATE, templateData, "t");
    expect(result).toHaveLength(1);
    expect(result[0].errors).toEqual([]);
    expect(result[0].session?.title).toBe("Databases");
  });
});

describe("row validation", () => {
  it("accepts a correct row and gives it a draft status", () => {
    const [first] = parse([row()]);
    expect(first.errors).toEqual([]);
    expect(first.session).toMatchObject({ title: "Databases", roomId: "A01", day: 6, start: 9, end: 11, status: "draft" });
  });

  it("numbers the error line the way the file is numbered", () => {
    const [first] = parse([row({ title: "" })]);
    expect(first.line).toBe(2);
    expect(first.errors).toContain("اسم المقرر ناقص");
  });

  it("rejects an unknown department", () => {
    expect(parse([row({ departmentId: "zz" })])[0].errors).toContain("القسم غير معروف");
  });

  it("rejects a group that belongs to another department", () => {
    expect(parse([row({ groupId: "cs-y1-g1" })])[0].errors).toContain("المجموعة غير معروفة لهذا القسم");
  });

  it("rejects an unknown room", () => {
    expect(parse([row({ roomId: "ZZ9" })])[0].errors).toContain("القاعة غير معروفة");
  });

  it("rejects an impossible weekday", () => {
    expect(parse([row({ day: "9" })])[0].errors).toContain("اليوم غير صالح");
  });

  it("rejects a start before the official window and says what the limit is", () => {
    const [first] = parse([row({ start: "7", end: "9" })]);
    expect(first.session).toBeUndefined();
    expect(first.errors).toContain("أقرب بداية مسموحة 8:00");
  });

  it("rejects an end after the official window", () => {
    const [first] = parse([row({ start: "20", end: "23" })]);
    expect(first.errors).toContain("آخر نهاية مسموحة 22:00");
  });

  it("rejects an end that is not after the start", () => {
    expect(parse([row({ start: "11", end: "11" })])[0].errors).toContain("وقت النهاية لازم يكون بعد وقت البداية");
  });

  it("accepts a half hour and rejects a quarter hour", () => {
    expect(parse([row({ start: "9.5" })])[0].errors).toEqual([]);
    expect(parse([row({ start: "9.25" })])[0].errors).toContain("الوقت بخطوات نصف ساعة (مثال 09:30)");
  });

  it("rejects an unknown week", () => {
    expect(parse([row({ week: "3" })])[0].errors).toContain("الأسبوع 1 أو 2 أو فارغ");
  });

  it("rejects an unknown session type", () => {
    expect(parse([row({ type: "تدريب" })])[0].errors).toContain("النوع: محاضرة أو سكشن أو معمل");
  });

  it("uses the title as the course when the course column is empty", () => {
    expect(parse([row({ course: "" })])[0].session?.course).toBe("Databases");
  });
});

describe("conflicts inside the file and against the saved schedule", () => {
  it("warns about the second row when the same class is repeated for the same group", () => {
    const result = parse([row(), row()]);
    expect(result[0].errors).toEqual([]);
    expect(result[1].errors).toEqual([]);
    expect(result[1].warnings[0]).toContain("مرتين");
  });

  it("accepts one shared lecture listed for two groups", () => {
    const result = parse([row(), row({ groupId: "ai-y1-g2" })]);
    expect(result[0].errors).toEqual([]);
    expect(result[1].errors).toEqual([]);
  });

  it("reports a room double booking between two rows", () => {
    const result = parse([row(), row({ title: "Networks", instructor: "Dr. Adel", groupId: "ai-y1-g2" })]);
    expect(result[1].errors[0]).toContain("المكان محجوز");
  });

  it("allows the same slot in week 1 and week 2", () => {
    const result = parse([row({ week: "1" }), row({ week: "2" })]);
    expect(result[0].errors).toEqual([]);
    expect(result[1].errors).toEqual([]);
  });

  it("reports a clash with a session that is already saved", () => {
    const existing: Session = { id: "saved1", title: "Physics", course: "PH 101", departmentId: "ai", instructor: "Dr. Adel", roomId: "A01", day: 6, start: 9, end: 11, type: "محاضرة", groupId: "ai-y1-g2" };
    const result = parse([row()], [existing]);
    expect(result[0].errors[0]).toContain("المكان محجوز");
  });
});
