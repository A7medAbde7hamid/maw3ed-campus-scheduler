import type { Room, Session } from "./types";

export type Conflict = { kind: "room" | "maintenance"; message: string; session?: Session };

export function findConflicts(candidate: Session, sessions: Session[], rooms: Room[]): Conflict[] {
  const room = rooms.find((item) => item.id === candidate.roomId);
  const conflicts: Conflict[] = [];
  const plannedMaintenance = room?.maintenance?.find((record) => {
    for (const date = new Date(`${record.startDate}T00:00:00`); date <= new Date(`${record.endDate}T23:59:59`); date.setDate(date.getDate() + 1)) {
      if (date.getDay() === candidate.day) return true;
    }
    return false;
  });
  if (plannedMaintenance) {
    conflicts.push({ kind: "maintenance", message: `${room?.name} ضمن الصيانة من ${plannedMaintenance.startDate} إلى ${plannedMaintenance.endDate}: ${plannedMaintenance.reason}` });
  } else if (room?.state === "maintenance" && !(room.maintenance?.length)) {
    conflicts.push({ kind: "maintenance", message: `${room.name} غير متاحة بسبب الصيانة${room.note ? `: ${room.note}` : "."}` });
  }
  for (const session of sessions) {
    if (session.id === candidate.id || session.day !== candidate.day) continue;
    const overlaps = candidate.start < session.end && candidate.end > session.start;
    if (overlaps && session.roomId === candidate.roomId) {
      conflicts.push({ kind: "room", message: `المكان محجوز لـ «${session.title}» في ${session.start}:00–${session.end}:00.`, session });
    }
  }
  return conflicts;
}
