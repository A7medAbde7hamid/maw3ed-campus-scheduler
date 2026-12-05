// The one place that decides which hours the timetable grid draws.
//
// The grid used to be a fixed list 9..17 while the college's window is
// 08:00-22:00, so appointments at 08:00 or after 17:00 existed in the data and
// were invisible on the board (brief phase 1, item 1). The grid is now derived
// from the same window the server validates against.
import { resolveWindow } from "./schedule-rules";

export const HOUR_HEIGHT = 70;

export function gridHours(window?: { start?: number; end?: number } | null): number[] {
  const resolved = resolveWindow({ window: window ?? undefined });
  const hours: number[] = [];
  for (let hour = resolved.start; hour < resolved.end; hour += 1) hours.push(hour);
  return hours;
}

// Vertical offset of a session inside the canvas, in the same units as HOUR_HEIGHT.
export function offsetInWindow(start: number, window?: { start?: number; end?: number } | null): number {
  const resolved = resolveWindow({ window: window ?? undefined });
  return (start - resolved.start) * HOUR_HEIGHT;
}

export function heightOf(start: number, end: number): number {
  return (end - start) * HOUR_HEIGHT;
}
