// Calendar export (.ics). Works in Google Calendar, Apple Calendar and Outlook.
// Each class repeats weekly. A class that belongs to week 1 or week 2 only repeats every 2 weeks.
export type IcsSession = { id: string; title: string; course?: string; type?: string; day: number; week?: number; start: number; end: number; roomId: string; instructor?: string };

const pad = (n: number) => String(n).padStart(2, "0");
// Decimal hours to HHMM: 9 -> 0900, 9.5 -> 0930 (30-minute steps, owner decision 1).
const hhmm = (value: number) => `${pad(Math.floor(value))}${pad(Math.round((value - Math.floor(value)) * 60))}`;
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const WEEKS = 16;

// Egypt runs on EET (+02:00) and switches to EEST (+03:00) from the last Friday
// of April at 00:00 until the last Thursday of October at 24:00. The old export
// declared a fixed +02:00, so every class between April and October landed one
// hour early in Google Calendar, Apple Calendar and Outlook.
//
// The rules below are the standard way to describe that in an .ics file: clients
// apply them to every occurrence, so a weekly class keeps its wall-clock time
// across a DST change instead of drifting.
//
// Known limitation: Egypt ends DST at 24:00 on the last Thursday of October, and
// in the years where that Thursday is the 31st the switch is at 1 November
// 00:00. The rule below puts it at the last Friday 00:00, which is the same
// instant in every other year. `cairoOffsetMinutes` is the reference for what
// the real timezone does, and the unit tests check both against each other.
function cairoTimezoneLines() {
  return [
    "BEGIN:VTIMEZONE",
    "TZID:Africa/Cairo",
    "X-LIC-LOCATION:Africa/Cairo",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0300",
    "TZNAME:EEST",
    "DTSTART:19700424T000000",
    "RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=-1FR",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0300",
    "TZOFFSETTO:+0200",
    "TZNAME:EET",
    "DTSTART:19701030T000000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1FR",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
}

// What Cairo really does at a given instant, in minutes east of UTC (+120 in
// winter, +180 during daylight saving). Used by the tests to prove the timezone
// definition above matches reality around both 2026 transitions.
export function cairoOffsetMinutes(instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), pick("hour"), pick("minute"), pick("second"));
  return Math.round((asUtc - instant.getTime()) / 60000);
}


function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = " " + rest.slice(74); }
  out.push(rest);
  return out.join("\r\n");
}

export function buildIcs(sessions: IcsSession[], opts: { anchor: string; calendarName: string; roomName?: (id: string) => string }) {
  const base = new Date(`${opts.anchor}T00:00:00Z`);
  const baseDow = base.getUTCDay();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Maw3ed//Campus Scheduler//AR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(opts.calendarName)}`, "X-WR-TIMEZONE:Africa/Cairo",
    ...cairoTimezoneLines(),
  ];
  for (const s of sessions) {
    const offset = ((s.day - baseDow + 7) % 7) + (s.week === 2 ? 7 : 0);
    const d = new Date(base.getTime() + offset * 86400000);
    const date = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    const room = opts.roomName ? opts.roomName(s.roomId) : s.roomId;
    const rule = s.week ? `RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=${WEEKS / 2}` : `RRULE:FREQ=WEEKLY;COUNT=${WEEKS}`;
    lines.push(
      "BEGIN:VEVENT", `UID:${esc(s.id)}@maw3ed`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Africa/Cairo:${date}T${hhmm(s.start)}00`, `DTEND;TZID=Africa/Cairo:${date}T${hhmm(s.end)}00`, rule,
      `SUMMARY:${esc(s.title)}`, `LOCATION:${esc(room)}`,
      `DESCRIPTION:${esc([s.type, s.instructor, s.week ? `الأسبوع ${s.week}` : ""].filter(Boolean).join(" - "))}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function downloadIcs(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Compact fingerprint of what a student sees, used to tell them when the published schedule changed.
export function scheduleSnapshot(sessions: IcsSession[]) {
  const snap: Record<string, string> = {};
  for (const s of sessions) snap[s.id] = `${s.title}|${s.day}|${s.week ?? 0}|${s.start}-${s.end}|${s.roomId}`;
  return snap;
}
export function diffSnapshots(prev: Record<string, string>, next: Record<string, string>) {
  let added = 0, removed = 0, changed = 0;
  for (const id of Object.keys(next)) { if (!(id in prev)) added++; else if (prev[id] !== next[id]) changed++; }
  for (const id of Object.keys(prev)) if (!(id in next)) removed++;
  return { added, removed, changed, total: added + removed + changed };
}
