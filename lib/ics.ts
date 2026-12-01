// Calendar export (.ics). Works in Google Calendar, Apple Calendar and Outlook.
// Each class repeats weekly. A class that belongs to week 1 or week 2 only repeats every 2 weeks.
export type IcsSession = { id: string; title: string; course?: string; type?: string; day: number; week?: number; start: number; end: number; roomId: string; instructor?: string };

const pad = (n: number) => String(n).padStart(2, "0");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const WEEKS = 16;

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
    "BEGIN:VTIMEZONE", "TZID:Africa/Cairo", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0200", "TZNAME:EET", "END:STANDARD", "END:VTIMEZONE",
  ];
  for (const s of sessions) {
    const offset = ((s.day - baseDow + 7) % 7) + (s.week === 2 ? 7 : 0);
    const d = new Date(base.getTime() + offset * 86400000);
    const date = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    const room = opts.roomName ? opts.roomName(s.roomId) : s.roomId;
    const rule = s.week ? `RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=${WEEKS / 2}` : `RRULE:FREQ=WEEKLY;COUNT=${WEEKS}`;
    lines.push(
      "BEGIN:VEVENT", `UID:${esc(s.id)}@maw3ed`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Africa/Cairo:${date}T${pad(s.start)}0000`, `DTEND;TZID=Africa/Cairo:${date}T${pad(s.end)}0000`, rule,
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
