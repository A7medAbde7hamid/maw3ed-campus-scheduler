// Published schedule protection (brief phase 1, item 7; product decision 4).
//
// Editing an appointment used to send it back to draft, so a normal correction
// made a published lecture vanish from the student portal until it was approved
// and published again, with no warning anywhere. A published appointment now
// keeps its published status through a save; the change is reported back to the
// caller and recorded, so the editor is told what students will see.
//
// This file is pure TypeScript with no Deno or Next imports so the browser, the
// edge function and the unit tests can share one rule instead of three copies.

export type GuardedSession = { id: string; title?: string; status?: string } & Record<string, unknown>;

// Fields that describe where a session is in the workflow rather than what it
// says. Two records that differ only here are the same appointment.
const stripWorkflow = (session: Record<string, unknown>) => {
  const copy = { ...session };
  for (const key of ["status", "submittedBy", "departmentReviewedBy", "coordinatorReviewedBy", "approvedBy", "note", "returnedAt"]) delete copy[key];
  return JSON.stringify(copy);
};

export type PublishedEdit = { id: string; title: string };

export type GuardResult<T extends GuardedSession> = { sessions: T[]; publishedEdits: PublishedEdit[] };

export function applyPublishedProtection<T extends GuardedSession>(previous: T[], next: T[]): GuardResult<T> {
  const before = new Map(previous.map((session) => [session.id, session]));
  const publishedEdits: PublishedEdit[] = [];
  const sessions = next.map((session) => {
    const old = before.get(session.id);
    if (!old || old.status !== "published" || session.status === "published") return session;
    if (stripWorkflow(old) !== stripWorkflow(session)) publishedEdits.push({ id: session.id, title: String(session.title ?? "") });
    // Keep the approval trail: the person who approved it stays on the record.
    return { ...session, status: "published", approvedBy: old.approvedBy ?? session.approvedBy };
  });
  return { sessions, publishedEdits };
}
