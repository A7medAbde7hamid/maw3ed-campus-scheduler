// The academic calendar: holidays, closures and exam periods as data. The
// schedule keeps its weekly pattern, so a day entry never edits sessions; it
// tells the screens which real dates are closed and which appointments land on
// them, so a coordinator can decide what to move.
import type { Session } from "./types";

export type CalendarKind = "holiday" | "closure" | "exam";
export type CalendarDay = { id?: string; day: string; kind: CalendarKind; label: string; note?: string | null };

export const CALENDAR_KINDS: { kind: CalendarKind; label: string }[] = [
  { kind: "holiday", label: "عطلة رسمية" },
  { kind: "closure", label: "إغلاق الكلية" },
  { kind: "exam", label: "فترة امتحانات" },
];

export const kindLabel = (kind: CalendarKind) => CALENDAR_KINDS.find((item) => item.kind === kind)?.label ?? kind;

// Same parity rule the portal uses: the anchor date starts week 1.
export function weekOfDate(date: string, anchor: string): 1 | 2 {
  const weeks = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000 / 7);
  return Math.abs(weeks) % 2 === 0 ? 1 : 2;
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// Sessions that a closed or exam date would hit, in date order.
export function dayConflicts(sessions: Session[], days: CalendarDay[], anchor: string): { day: CalendarDay; sessions: Session[] }[] {
  return [...days]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((day) => {
      const weekday = weekdayOf(day.day);
      const week = weekOfDate(day.day, anchor);
      const hits = sessions
        .filter((session) => session.day === weekday && (!session.week || session.week === week))
        .sort((a, b) => a.start - b.start);
      return { day, sessions: hits };
    })
    .filter((entry) => entry.sessions.length > 0);
}

export function upcoming(days: CalendarDay[], today: string): CalendarDay[] {
  return days.filter((day) => day.day >= today).sort((a, b) => a.day.localeCompare(b.day));
}
