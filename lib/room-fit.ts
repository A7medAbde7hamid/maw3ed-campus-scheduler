import type { Room, Session } from "./types";

export type RoomFitWarning = { kind: "kind-mismatch"; message: string };

// A lab belongs in a lab, and a lecture does not belong in one. The room kind is
// optional and most rooms have none yet, so nothing fires until the college sets
// it; the warning never blocks a save, it just says what looks wrong.
export function roomFitWarnings(session: Pick<Session, "type" | "roomId">, room?: Room | null): RoomFitWarning[] {
  if (!room) return [];
  const warnings: RoomFitWarning[] = [];
  if (room.kind === "معمل" && session.type === "محاضرة") {
    warnings.push({ kind: "kind-mismatch", message: `${room.name} مسجّل كمعمل، والمحاضرة النظرية تحتاج قاعة.` });
  }
  if (room.kind === "قاعة" && session.type === "معمل") {
    warnings.push({ kind: "kind-mismatch", message: `${room.name} مسجّل كقاعة نظرية، والمعمل يحتاج معملًا.` });
  }
  return warnings;
}
