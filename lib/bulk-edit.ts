import type { Session } from "./types";

export type BulkPatch = { roomId?: string; type?: Session["type"]; instructor?: string };

// One patch over many sessions. Only the fields the operator filled in change,
// and a session that would come out identical is left out of the result, so the
// save never reports an edit it did not make.
export function applyBulkPatch(sessions: Session[], ids: string[], patch: BulkPatch): Session[] {
  const chosen = new Set(ids);
  const instructor = patch.instructor?.trim();
  return sessions
    .filter((session) => chosen.has(session.id))
    .map((session) => {
      const next: Session = { ...session };
      if (patch.roomId) next.roomId = patch.roomId;
      if (patch.type) next.type = patch.type;
      if (instructor) next.instructor = instructor;
      return next;
    })
    .filter((next, index) => {
      const before = sessions.filter((session) => chosen.has(session.id))[index];
      return JSON.stringify(before) !== JSON.stringify(next);
    });
}
