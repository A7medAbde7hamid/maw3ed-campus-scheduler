// Time values in MAW3ED are decimal hours: 9 = 09:00, 9.5 = 09:30, 10.75 = 10:45.
// The smallest step the college allows is 30 minutes (owner decision 1), so every
// validator accepts multiples of 0.5 and every screen formats through this file.
export const STEP_HOURS = 0.5;

export function formatTime(value: number): string {
  const hours = Math.floor(value);
  const minutes = Math.round((value - hours) * 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function isHalfHourStep(value: unknown): boolean {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 24) return false;
  return Math.abs(value * 2 - Math.round(value * 2)) < 1e-9;
}

// Every start and end a form may offer between the window bounds.
export function timeOptions(start: number, end: number, step = STEP_HOURS): number[] {
  const out: number[] = [];
  for (let value = start; value <= end + 1e-9; value += step) out.push(Math.round(value * 100) / 100);
  return out;
}
