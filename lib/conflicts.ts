import type { Room, Session } from "./types";

export type Conflict = { kind: "room" | "maintenance"; message: string; session?: Session };

export function findConflicts(candidate: Session, sessions: Session[], rooms: Room[]): Conflict[] {
  const room = rooms.find((item) => item.id === candidate.roomId);
  const conflicts: Conflict[] = [];
  if (room?.state === "maintenance") {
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
