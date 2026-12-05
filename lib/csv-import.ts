import { findConflicts, findWarnings } from "./conflicts";
import { checkSessionTime, describeTimeIssue, resolveWindow } from "./schedule-rules";
import type { ScheduleData, Session } from "./types";

// CSV import: parsing and validation live here, not inside the page, so the
// preview and the unit tests run exactly the same code. The rules are the ones
// the campus-api edge function applies on save: known department, group of that
// department, known room, valid weekday, session window from lib/schedule-rules.

export const DAY_NAMES: Record<string, number> = {
  "الأحد": 0, "الاحد": 0, "الإثنين": 1, "الاثنين": 1, "الثلاثاء": 2, "الأربعاء": 3, "الاربعاء": 3, "الخميس": 4, "الجمعة": 5, "السبت": 6,
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

export const CSV_TEMPLATE = "title,course,instructor,departmentId,groupId,roomId,day,start,end,type,week\nDatabases,CS 204,Dr. Example,ai,ai-y2-g1,A01,sat,9,11,محاضرة,\n";

export const SESSION_TYPES: Session["type"][] = ["محاضرة", "سكشن", "معمل"];

export type ImportRow = { line: number; session?: Session; errors: string[]; warnings: string[] };

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function parseImportCsv(csv: string, data: ScheduleData, idBase: string): ImportRow[] {
  if (!csv.trim()) return [];
  const rows = parseCsv(csv);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim());
  const idx = (key: string) => head.indexOf(key);
  const out: ImportRow[] = [];
  const accepted: Session[] = [];
  rows.slice(1).forEach((row, n) => {
    const get = (key: string) => (row[idx(key)] ?? "").trim();
    const errors: string[] = [];
    const warnings: string[] = [];
    const dayRaw = get("day").toLowerCase();
    const day = /^\d$/.test(dayRaw) ? Number(dayRaw) : DAY_NAMES[dayRaw] ?? DAY_NAMES[dayRaw.slice(0, 3)];
    const start = Number(get("start"));
    const end = Number(get("end"));
    const week = get("week") ? Number(get("week")) : undefined;
    const type = (get("type") || "محاضرة") as Session["type"];
    if (!get("title")) errors.push("اسم المقرر ناقص");
    if (!data.departments.some((department) => department.id === get("departmentId"))) errors.push("القسم غير معروف");
    if (!data.groups.some((group) => group.id === get("groupId") && group.departmentId === get("departmentId"))) errors.push("المجموعة غير معروفة لهذا القسم");
    if (!data.rooms.some((room) => room.id === get("roomId"))) errors.push("القاعة غير معروفة");
    if (day === undefined || day < 0 || day > 6) errors.push("اليوم غير صالح");
    const window = resolveWindow(data);
    const timeIssue = checkSessionTime(start, end, window);
    if (timeIssue) errors.push(describeTimeIssue(timeIssue, window));
    if (week !== undefined && week !== 1 && week !== 2) errors.push("الأسبوع 1 أو 2 أو فارغ");
    if (!SESSION_TYPES.includes(type)) errors.push("النوع: محاضرة أو سكشن أو معمل");
    let session: Session | undefined;
    if (!errors.length) {
      session = { id: `imp${idBase}${n}`, title: get("title"), course: get("course") || get("title"), instructor: get("instructor") || "غير محدد", departmentId: get("departmentId"), groupId: get("groupId"), roomId: get("roomId"), day: day as number, start, end, type, week: week as 1 | 2 | undefined, status: "draft" };
      const issues = findConflicts(session, [...data.sessions, ...accepted], data.rooms);
      if (issues.length) { errors.push(issues[0].message); session = undefined; }
      else { warnings.push(...findWarnings(session, [...data.sessions, ...accepted]).map((item) => item.message)); accepted.push(session); }
    }
    out.push({ line: n + 2, session, errors, warnings });
  });
  return out;
}
