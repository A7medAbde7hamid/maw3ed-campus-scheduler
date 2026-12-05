import type { Room, Session } from "./types";
import { formatTime } from "./time";

// The room every online session points at. It is never treated as a physical room.
export const ONLINE_ROOM_ID = "Online";

export type ConflictKind = "room" | "maintenance" | "instructor" | "group";
export type Conflict = { kind: ConflictKind; message: string; session?: Session };

// Two sessions overlap when they are on the same day and their time ranges intersect.
// A session ending at 11 and another starting at 11 do not overlap.
// A session without a week runs every week. Week 1 and week 2 sessions never meet each other.
export function weeksOverlap(a: Session, b: Session): boolean {
  return !a.week || !b.week || a.week === b.week;
}

// The same class listed once per group (a lecture or section shared by several groups: same course, instructor, room and time) is not a clash with itself.
export function sameClass(a: Session, b: Session): boolean {
  return a.title === b.title && a.instructor === b.instructor && a.roomId === b.roomId && a.day === b.day && a.start === b.start && a.end === b.end;
}

// A shared lecture is the same class listed for several groups on purpose, and
// the college says groups are not fixed: one doctor may give four lectures a day
// spread across fifteen sections. So nothing here assumes a fixed group-to-
// lecture mapping, and a repeated class is never blocked.
//
// The same class listed twice for the same group is worth pointing out - it
// doubles the row in that group's week - but only as a warning the coordinator
// can accept (owner decision, remediation brief section 6 rule 4).
export function duplicateOfSameGroup(a: Session, b: Session): boolean {
  return Boolean(a.groupId) && a.groupId === b.groupId && sameClass(a, b);
}

export type Warning = { kind: "duplicate"; message: string; session: Session };

// Non-blocking notes for a candidate session. Nothing in this list stops a save.
export function findWarnings(candidate: Session, sessions: Session[]): Warning[] {
  const warnings: Warning[] = [];
  for (const session of sessions) {
    if (session.id === candidate.id) continue;
    if (timesOverlap(candidate, session) && duplicateOfSameGroup(candidate, session)) {
      warnings.push({ kind: "duplicate", message: `نفس المحاضرة مسجلة مرتين لنفس المجموعة في ${timeLabel(session)}. راجعها إن كانت غير مقصودة.`, session });
    }
  }
  return warnings;
}

// Maintenance windows are calendar dates with no time zone of their own, so the
// weekday is always read in UTC, on the client and on the edge function alike.
// Parsing them as local time made the preview and the save disagree.
export function maintenanceMatch(record: { startDate: string; endDate: string }, weekday: number): boolean {
  const start = Date.parse(`${record.startDate}T00:00:00Z`);
  const end = Date.parse(`${record.endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return false;
  const span = Math.min(Math.floor((end - start) / 86400000), 366);
  for (let index = 0; index <= span; index += 1) {
    if (new Date(start + index * 86400000).getUTCDay() === weekday) return true;
  }
  return false;
}

export function timesOverlap(a: Session, b: Session): boolean {
  return a.day === b.day && weeksOverlap(a, b) && a.start < b.end && a.end > b.start;
}

const normalizeName = (value?: string) => (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const timeLabel = (session: Session) => `${formatTime(session.start)}–${formatTime(session.end)}`;

export function findConflicts(candidate: Session, sessions: Session[], rooms: Room[]): Conflict[] {
  const room = rooms.find((item) => item.id === candidate.roomId);
  const conflicts: Conflict[] = [];

  // 1. Room maintenance
  const plannedMaintenance = room?.maintenance?.find((record) => maintenanceMatch(record, candidate.day));
  if (plannedMaintenance) {
    conflicts.push({ kind: "maintenance", message: `${room?.name} ضمن الصيانة من ${plannedMaintenance.startDate} إلى ${plannedMaintenance.endDate}: ${plannedMaintenance.reason}` });
  } else if (room?.state === "maintenance" && !(room.maintenance?.length)) {
    conflicts.push({ kind: "maintenance", message: `${room.name} غير متاحة بسبب الصيانة${room.note ? `: ${room.note}` : "."}` });
  }

  // 2. Overlap with other sessions: same room, same instructor, or same student group
  const instructor = normalizeName(candidate.instructor);
  for (const session of sessions) {
    if (session.id === candidate.id) continue;
    if (!timesOverlap(candidate, session) || sameClass(candidate, session)) continue;
    // The Online room has no seats to double-book: many groups run online at once.
    if (session.roomId === candidate.roomId && candidate.roomId !== ONLINE_ROOM_ID) {
      conflicts.push({ kind: "room", message: `المكان محجوز لـ «${session.title}» في ${timeLabel(session)}.`, session });
    }
    if (instructor && instructor === normalizeName(session.instructor)) {
      conflicts.push({ kind: "instructor", message: `${candidate.instructor} عنده «${session.title}» في نفس الوقت ${timeLabel(session)}.`, session });
    }
    if (candidate.groupId && candidate.groupId === session.groupId) {
      conflicts.push({ kind: "group", message: `المجموعة عندها «${session.title}» في نفس الوقت ${timeLabel(session)}.`, session });
    }
  }
  return conflicts;
}
