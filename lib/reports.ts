import type { Room, Session } from "./types";

export type RoomLoad = { id: string; name: string; hours: number; share: number };
export type LecturerLoad = { instructor: string; hours: number; sessions: number };

const hours = (session: Session) => Math.max(0, session.end - session.start);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

// Hours booked per room against the hours the college is open, so a coordinator
// sees which rooms are oversubscribed and which sit empty.
export function roomUtilisation(sessions: Session[], rooms: Room[], window: { start: number; end: number }): RoomLoad[] {
  const open = Math.max(1, window.end - window.start);
  return rooms
    .map((room) => {
      const booked = sum(sessions.filter((session) => session.roomId === room.id).map(hours));
      return { id: room.id, name: room.name, hours: Math.round(booked * 10) / 10, share: Math.round((booked / open) * 1000) / 10 };
    })
    .sort((a, b) => b.hours - a.hours);
}

// Teaching hours per lecturer, busiest first: the number a department head needs
// before agreeing to one more assignment.
export function lecturerLoad(sessions: Session[]): LecturerLoad[] {
  const map = new Map<string, { hours: number; sessions: number }>();
  for (const session of sessions) {
    const key = (session.instructor ?? "").trim() || "غير محدد";
    const entry = map.get(key) ?? { hours: 0, sessions: 0 };
    entry.hours += hours(session);
    entry.sessions += 1;
    map.set(key, entry);
  }
  return [...map.entries()]
    .map(([instructor, entry]) => ({ instructor, hours: Math.round(entry.hours * 10) / 10, sessions: entry.sessions }))
    .sort((a, b) => b.hours - a.hours);
}

export type Funnel = { stage: string; label: string; count: number };

const STAGES: { stage: string; label: string }[] = [
  { stage: "draft", label: "مسودة" },
  { stage: "submitted", label: "مرسل للمراجعة" },
  { stage: "department_reviewed", label: "مراجعة القسم" },
  { stage: "coordinator_reviewed", label: "المراجعة العامة" },
  { stage: "approved", label: "معتمد" },
  { stage: "published", label: "منشور" },
];

export function approvalFunnel(sessions: Session[]): Funnel[] {
  return STAGES.map(({ stage, label }) => ({ stage, label, count: sessions.filter((session) => (session.status ?? "draft") === stage).length }));
}

export function totals(sessions: Session[], rooms: Room[], window: { start: number; end: number }) {
  const open = Math.max(1, window.end - window.start);
  const booked = sum(sessions.map(hours));
  const capacity = rooms.filter((room) => room.id !== "Online").length * open;
  return {
    sessions: sessions.length,
    hours: Math.round(booked * 10) / 10,
    rooms: rooms.length,
    utilisation: capacity ? Math.round((booked / capacity) * 1000) / 10 : 0,
  };
}
