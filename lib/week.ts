export const DEFAULT_WEEK_ANCHOR = "2026-11-28";
const cairoDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
export function currentWeek(anchor: string = DEFAULT_WEEK_ANCHOR): 1 | 2 {
  const days = Math.floor((Date.parse(`${cairoDate()}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000);
  const n = Math.floor(days / 7);
  return Math.abs(n) % 2 === 0 ? 1 : 2;
}
