// The schedule itself: its shape, the conflict rules applied to it, and how it
// is read from and written to the database.
import { admin } from "./config.ts";
import { recordHistory } from "./limits.ts";
import { emptySchedule } from "./baseline.ts";
import { resolveWindow } from "./rules.ts";
import type { Schedule } from "./baseline.ts";
import { catalogLinkIssue, type CatalogIds } from "./catalog-link.ts";

export function rosterName(value: unknown) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return name && name !== "طالب" ? name.slice(0, 120) : null;
}

export type Slot = { title?: string; instructor?: string; roomId?: string; day: number; week?: number; start: number; end: number };
export function weeksOverlap(a: Slot, b: Slot) {
  return !a.week || !b.week || a.week === b.week;
}
export function sameClass(a: Slot, b: Slot) {
  return a.title === b.title && a.instructor === b.instructor && a.roomId === b.roomId && a.day === b.day && a.start === b.start && a.end === b.end;
}
export function timesOverlap(a: Slot, b: Slot) {
  return a.day === b.day && weeksOverlap(a, b) && a.start < b.end && a.end > b.start;
}

export function normalizeName(value?: string) {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

// Calendar dates only, so the weekday is read in UTC here and on the client
// (lib/conflicts.ts). The span is capped at a year, the same limit the
// maintenance form enforces.
export function maintenanceMatch(record: { startDate: string; endDate: string }, weekday: number) {
  const start = Date.parse(`${record.startDate}T00:00:00Z`);
  const end = Date.parse(`${record.endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return false;
  const span = Math.min(Math.floor((end - start) / 86400000), 366);
  for (let index = 0; index <= span; index += 1) if (new Date(start + index * 86400000).getUTCDay() === weekday) return true;
  return false;
}

// A repeated class for the same group is worth telling the coordinator about,
// but it never blocks a save: the college says groups are not fixed, and shared
// lectures are normal (owner decision, remediation brief section 6 rule 4).
export function findWarnings(candidate: Schedule["sessions"][number], sessions: Schedule["sessions"]) {
  const warnings: string[] = [];
  for (const session of sessions) {
    if (session.id === candidate.id) continue;
    if (timesOverlap(candidate, session) && sameClass(candidate, session) && candidate.groupId && candidate.groupId === session.groupId) {
      warnings.push(`نفس المحاضرة «${session.title}» مسجلة مرتين لنفس المجموعة في ${session.start}:00–${session.end}:00.`);
    }
  }
  return warnings;
}

// The room every online session points at; it is never treated as a physical room.
export const ONLINE_ROOM_ID = "Online";

// A room is closed for a session when its maintenance covers that weekday and
// today is inside the window, or when it is switched off with no window at all.
export function roomClosedFor(room: Schedule["rooms"][number], day: number, today: string) {
  if (room.maintenance?.length) {
    return room.maintenance.some((record) => maintenanceMatch(record, day) && record.startDate <= today && record.endDate >= today);
  }
  return room.state === "maintenance";
}

export function findIssues(candidate: Schedule["sessions"][number], sessions: Schedule["sessions"], rooms: Schedule["rooms"]) {
  const issues: string[] = [];
  const room = rooms.find((item) => item.id === candidate.roomId);
  const maintenance = room?.maintenance?.find((record) => maintenanceMatch(record, candidate.day));
  if (maintenance) issues.push(`${room?.name} ضمن الصيانة من ${maintenance.startDate} إلى ${maintenance.endDate}: ${maintenance.reason}`);
  else if (room?.state === "maintenance" && !room.maintenance?.length) issues.push(`${room.name} غير متاحة بسبب الصيانة${room.note ? `: ${room.note}` : "."}`);
  const instructor = normalizeName(candidate.instructor);
  for (const session of sessions) {
    if (session.id === candidate.id) continue;
    const when = `${session.start}:00–${session.end}:00`;
    if (!timesOverlap(candidate, session) || sameClass(candidate, session)) continue;
    if (session.roomId === candidate.roomId && candidate.roomId !== ONLINE_ROOM_ID) issues.push(`المكان محجوز لـ «${session.title}» في ${when}.`);
    if (instructor && instructor === normalizeName(session.instructor)) issues.push(`${candidate.instructor} عنده «${session.title}» في نفس الوقت ${when}.`);
    if (candidate.groupId && candidate.groupId === session.groupId) issues.push(`المجموعة عندها «${session.title}» في نفس الوقت ${when}.`);
  }
  return issues;
}

export async function ensureScheduleSeed() {
  const { error } = await admin.from("campus_schedule").upsert({
    id: "current", data: emptySchedule, version: 1, updated_at: new Date().toISOString(), updated_by: null,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
}

export async function readSchedule() {
  let { data, error } = await admin.from("campus_schedule").select("data,version").eq("id", "current").maybeSingle();
  if (!data && !error) { await ensureScheduleSeed(); ({ data, error } = await admin.from("campus_schedule").select("data,version").eq("id", "current").maybeSingle()); }
  if (error || !data) return null;
  const schedule = data.data as any;
  if (!schedule.weekAnchor) schedule.weekAnchor = "2026-11-28";
  return { schedule: schedule as Schedule, version: Number(data.version ?? 1) };
}

export async function saveSchedule(userId: string, currentVersion: number, data: Schedule, options?: { previous?: Schedule; action?: string }) {
  // The timetable no longer carries a global "published" flag: the truth is each
  // session's own status, so no single boolean can claim the schedule is or is
  // not published while one unrelated session sits in draft. Drop the old key
  // if a client or an older snapshot still sends it.
  const clean = { ...(data as any) };
  delete clean.published;
  const { data: saved, error } = await admin.from("campus_schedule")
    .update({ data: clean, version: currentVersion + 1, updated_at: new Date().toISOString(), updated_by: userId })
    .eq("id", "current").eq("version", currentVersion).select("version").maybeSingle();
  if (error) throw error;
  if (!saved) return false;
  // Keep what was replaced, before anyone can need it back.
  if (options?.previous) await recordHistory({ version: currentVersion, newVersion: currentVersion + 1, snapshot: options.previous, actor: userId, action: options.action ?? "schedule-save" });
  return true;
}

const isHalfHour = (value: any) => typeof value === "number" && Number.isFinite(value) && Math.abs(value * 2 - Math.round(value * 2)) < 1e-9;

export function validateSchedule(payload: any, catalog?: CatalogIds): string | null {
  if (!payload || !Array.isArray(payload.rooms) || !Array.isArray(payload.sessions) || !Array.isArray(payload.departments) || !Array.isArray(payload.groups)) return "بيانات الجدول غير مكتملة.";
  const ids = new Set<string>();
  const window = resolveWindow(payload);
  if (payload.sessions.length > 3000 || payload.rooms.length > 500) return "حجم البيانات أكبر من المسموح.";
  for (const session of payload.sessions) {
    if (!session.id || ids.has(session.id)) return "يوجد رقم موعد مفقود أو مكرر.";
    ids.add(session.id);
    const roomExists = payload.rooms.some((room: any) => room.id === session.roomId);
    const departmentExists = payload.departments.some((department: any) => department.id === session.departmentId);
    const group = payload.groups.find((candidate: any) => candidate.id === session.groupId);
    if (catalog) {
      const linkIssue = catalogLinkIssue(session, catalog);
      if (linkIssue) return linkIssue;
    }
    if (!session.title?.trim() || !session.course?.trim() || !roomExists || !departmentExists || !group || group.departmentId !== session.departmentId || !Number.isInteger(session.day) || session.day < 0 || session.day > 6 || ![undefined, 1, 2].includes(session.week) || !isHalfHour(session.start) || !isHalfHour(session.end) || String(session.title).length > 200 || String(session.course).length > 200 || String(session.instructor ?? "").length > 200 || session.start < window.start || session.end > window.end || session.end <= session.start || !["محاضرة", "سكشن", "معمل"].includes(session.type)) return "تحقق من المادة والقسم والمجموعة والقاعة والوقت.";
  }
  return null;
}
