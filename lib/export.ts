// Timetable export: a CSV for spreadsheets that take one, and a real .xlsx for
// Excel. No dependency: the .xlsx is a zip of the four XML parts Excel needs,
// written with stored (uncompressed) entries, which Excel opens normally.
import type { Department, Room, ScheduleData, Session, StudyGroup } from "./types";
import { formatTime } from "./time";

export type Cell = string | number;
export type Sheet = { name: string; headers: string[]; rows: Cell[][] };

const WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const STATUS: Record<string, string> = {
  draft: "مسودة", submitted: "مرسل للمراجعة", department_reviewed: "مراجعة القسم",
  coordinator_reviewed: "المراجعة العامة", approved: "معتمد", published: "منشور",
};

export function scheduleRows(schedule: Pick<ScheduleData, "sessions" | "rooms" | "groups" | "departments">): Sheet {
  const rooms = new Map<string, Room>(schedule.rooms.map((room) => [room.id, room]));
  const groups = new Map<string, StudyGroup>(schedule.groups.map((group) => [group.id, group]));
  const departments = new Map<string, Department>(schedule.departments.map((department) => [department.id, department]));
  const rows = [...schedule.sessions]
    .sort((a, b) => a.day - b.day || a.start - b.start || a.title.localeCompare(b.title))
    .map((session: Session) => [
      WEEKDAYS[session.day] ?? String(session.day),
      formatTime(session.start),
      formatTime(session.end),
      session.title,
      session.course,
      session.type,
      rooms.get(session.roomId)?.name ?? session.roomId,
      rooms.get(session.roomId)?.building ?? "",
      session.instructor,
      departments.get(session.departmentId)?.name ?? session.departmentId,
      session.groupId ? groups.get(session.groupId)?.label ?? session.groupId : "",
      session.week ? `الأسبوع ${session.week}` : "كل أسبوع",
      STATUS[session.status ?? "draft"] ?? session.status ?? "",
    ]);
  return {
    name: "الجدول",
    headers: ["اليوم", "من", "إلى", "المادة", "الكود", "النوع", "القاعة", "المبنى", "المحاضر", "القسم", "المجموعة", "الأسبوع", "الحالة"],
    rows,
  };
}

const escapeCsv = (value: Cell) => {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// The BOM is what makes Excel read Arabic in the right encoding.
export function toCsv(sheet: Sheet): string {
  const lines = [sheet.headers, ...sheet.rows].map((row) => row.map(escapeCsv).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + name.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);      // version needed
    view.setUint16(6, 0x0800, true);  // UTF-8 names
    view.setUint16(8, 0, true);       // stored
    view.setUint16(10, 0, true);      // time
    view.setUint16(12, 0x21, true);   // date (1980-01-01)
    view.setUint32(14, crc, true);
    view.setUint32(18, entry.data.length, true);
    view.setUint32(22, entry.data.length, true);
    view.setUint16(26, name.length, true);
    view.setUint16(28, 0, true);
    local.set(name, 30);
    chunks.push(local, entry.data);

    const dir = new Uint8Array(46 + name.length);
    const dirView = new DataView(dir.buffer);
    dirView.setUint32(0, 0x02014b50, true);
    dirView.setUint16(4, 20, true);
    dirView.setUint16(6, 20, true);
    dirView.setUint16(8, 0x0800, true);
    dirView.setUint16(10, 0, true);
    dirView.setUint16(12, 0, true);
    dirView.setUint16(14, 0x21, true);
    dirView.setUint32(16, crc, true);
    dirView.setUint32(20, entry.data.length, true);
    dirView.setUint32(24, entry.data.length, true);
    dirView.setUint16(28, name.length, true);
    dirView.setUint32(42, offset, true);
    dir.set(name, 46);
    central.push(dir);
    offset += local.length + entry.data.length;
  }
  const centralSize = central.reduce((total, part) => total + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const total = offset + centralSize + end.length;
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...chunks, ...central, end]) { output.set(part, cursor); cursor += part.length; }
  return output;
}

const xmlEscape = (value: Cell) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function columnName(index: number): string {
  let name = "";
  let value = index + 1;
  while (value > 0) {
    const rest = (value - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function sheetXml(sheet: Sheet): string {
  const all = [sheet.headers, ...sheet.rows];
  const rows = all.map((row, rowIndex) => {
    const cells = row.map((cell, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof cell === "number" && Number.isFinite(cell)) return `<c r="${ref}"><v>${cell}</v></c>`;
      const style = rowIndex === 0 ? ' s="1"' : "";
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(cell)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetData>${rows}</sheetData></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;

export function buildXlsx(sheet: Sheet): Uint8Array {
  const encoder = new TextEncoder();
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(sheet.name).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: STYLES },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml(sheet) },
  ];
  return zip(files.map((file) => ({ name: file.name, data: encoder.encode(file.data) })));
}

// A printable sheet in a new window: the browser's own "save as PDF" gives the
// college a real PDF without shipping a PDF library, and the page is the table
// itself rather than a screenshot of the board.
export function printSheet(sheet: Sheet, title: string): boolean {
  const win = window.open("", "_blank");
  if (!win) return false;
  const rows = [sheet.headers, ...sheet.rows].map((row, index) => {
    const tag = index === 0 ? "th" : "td";
    return `<tr>${row.map((cell) => `<${tag}>${xmlEscape(cell)}</${tag}>`).join("")}</tr>`;
  }).join("");
  win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${xmlEscape(title)}</title><style>
    body{font-family:"Cairo","Segoe UI",Tahoma,sans-serif;padding:24px;color:#1f2a26}
    h1{font-size:18px;margin:0 0 4px}
    p.meta{font-size:11px;color:#6b7570;margin:0 0 16px}
    table{width:100%;border-collapse:collapse;font-size:10px}
    th,td{border:1px solid #d9e0dc;padding:5px 6px;text-align:right}
    th{background:#f2f6f4;font-size:10px}
    tr:nth-child(even) td{background:#fafcfb}
    @page{size:A4 landscape;margin:12mm}
  </style></head><body><h1>${xmlEscape(title)}</h1><p class="meta">${sheet.rows.length} موعدًا · مَوعد</p><table>${rows}</table></body></html>`);
  win.document.close();
  win.focus();
  win.setTimeout(() => win.print(), 400);
  return true;
}

export function downloadFile(content: BlobPart | Uint8Array, filename: string, type: string) {
  const part: BlobPart = content instanceof Uint8Array ? (content.slice().buffer as ArrayBuffer) : content;
  const url = URL.createObjectURL(new Blob([part], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
