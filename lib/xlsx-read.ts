// Reading rows back out of an .xlsx file. An xlsx is a zip of XML parts; Excel
// writes the parts deflated, and both the browser and Node can inflate them with
// DecompressionStream("deflate-raw"), so this needs no dependency. Only the first
// worksheet and the shared strings are read: enough for a timetable sheet, and
// everything else in the workbook is ignored.

type Entry = { method: number; data: Uint8Array };

const decode = (bytes: Uint8Array) => new TextDecoder("utf-8").decode(bytes);

function readZip(buffer: ArrayBuffer): Map<string, Entry> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 65558; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("الملف ليس ملف Excel صالحًا.");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map<string, Entry>();
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("بنية ملف Excel غير مفهومة.");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    entries.set(name, { method, data: bytes.subarray(start, start + compressedSize) });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflate(entry: Entry): Promise<string> {
  if (entry.method === 0) return decode(entry.data);
  if (entry.method !== 8) throw new Error("طريقة ضغط ملف Excel غير مدعومة.");
  const copy = new Uint8Array(entry.data.byteLength);
  copy.set(entry.data);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return decode(new Uint8Array(await new Response(stream).arrayBuffer()));
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const unescapeXml = (text: string) => text.replace(/&(amp|lt|gt|quot|apos|#\d+);/g, (match, name: string) => (name.startsWith("#") ? String.fromCodePoint(Number(name.slice(1))) : ENTITIES[match] ?? match));
const textOf = (xml: string) => unescapeXml(xml.replace(/<[^>]+>/g, ""));

function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/.exec(reference)?.[1] ?? "A";
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

export async function readXlsxRows(buffer: ArrayBuffer): Promise<string[][]> {
  const entries = readZip(buffer);
  const sheetName = [...entries.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
  if (!sheetName) throw new Error("الملف لا يحتوي على ورقة عمل.");
  const sheet = await inflate(entries.get(sheetName)!);
  const shared = entries.get("xl/sharedStrings.xml");
  const strings: string[] = [];
  if (shared) {
    const xml = await inflate(shared);
    for (const match of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) strings.push(textOf(match[1]));
  }
  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attributes = cellMatch[1];
      const reference = /r="([A-Z]+\d+)"/.exec(attributes)?.[1] ?? "A1";
      const type = /t="([^"]+)"/.exec(attributes)?.[1];
      const value = /<v>([\s\S]*?)<\/v>/.exec(cellMatch[2])?.[1];
      const inline = /<is>([\s\S]*?)<\/is>/.exec(cellMatch[2])?.[1];
      const text = type === "s" && value !== undefined ? strings[Number(value)] ?? "" : inline !== undefined ? textOf(inline) : value !== undefined ? unescapeXml(value) : "";
      row[columnIndex(reference)] = text;
    }
    for (let index = 0; index < row.length; index += 1) if (row[index] === undefined) row[index] = "";
    if (row.some((cell) => cell.trim())) rows.push(row);
  }
  return rows;
}

// The import screen already understands CSV, so an uploaded sheet goes through
// the same parser after this conversion.
export function rowsToCsv(rows: string[][]): string {
  // Excel leaves a trailing empty cell out of the XML, so rows come back short.
  // Padding to the widest row keeps the columns lined up for the CSV parser.
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return rows
    .map((row) => Array.from({ length: width }, (_, index) => row[index] ?? "")
      .map((cell) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(","))
    .join("\n");
}
