import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { buildXlsx } from "../lib/export";
import { readXlsxRows, rowsToCsv } from "../lib/xlsx-read";

const encoder = new TextEncoder();

// A minimal zip writer for the test: the reader must cope with both stored and
// deflated entries, because Excel deflates and our own export does not.
function buildZip(files: { name: string; text: string }[], deflate: boolean): ArrayBuffer {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const raw = encoder.encode(file.text);
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const name = encoder.encode(file.name);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(8, deflate ? 8 : 0, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, raw.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, data);
    const entry = new Uint8Array(46 + name.length);
    const entryView = new DataView(entry.buffer);
    entryView.setUint32(0, 0x02014b50, true);
    entryView.setUint16(4, 20, true);
    entryView.setUint16(6, 20, true);
    entryView.setUint16(10, deflate ? 8 : 0, true);
    entryView.setUint32(20, data.length, true);
    entryView.setUint32(24, raw.length, true);
    entryView.setUint16(28, name.length, true);
    entryView.setUint32(42, offset, true);
    entry.set(name, 46);
    central.push(entry);
    offset += local.length + data.length;
  }
  const centralSize = central.reduce((total, entry) => total + entry.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const total = all.reduce((size, part) => size + part.length, 0);
  const buffer = new Uint8Array(total);
  let cursor = 0;
  for (const part of all) { buffer.set(part, cursor); cursor += part.length; }
  return buffer.buffer;
}

describe("xlsx reader", () => {
  it("reads back the sheet our own export writes", async () => {
    const file = buildXlsx({ name: "الجدول", headers: ["اليوم", "من", "المحاضر"], rows: [["الأحد", "08:00", "د. منى"], ["السبت", 2, "د. أحمد"]] });
    const rows = await readXlsxRows(file.buffer as ArrayBuffer);
    expect(rows[0]).toEqual(["اليوم", "من", "المحاضر"]);
    expect(rows[1]).toEqual(["الأحد", "08:00", "د. منى"]);
    expect(rows[2]).toEqual(["السبت", "2", "د. أحمد"]);
  });

  it("reads a deflated sheet with shared strings, the way Excel writes it", async () => {
    const sheet = '<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>CS 204</t></is></c><c r="C2"><v>9</v></c></row></sheetData></worksheet>';
    const shared = '<?xml version="1.0"?><sst><si><t>المادة</t></si><si><t>الكود</t></si></sst>';
    const file = buildZip([{ name: "xl/worksheets/sheet1.xml", text: sheet }, { name: "xl/sharedStrings.xml", text: shared }], true);
    const rows = await readXlsxRows(file);
    expect(rows[0]).toEqual(["المادة", "الكود"]);
    expect(rows[1]).toEqual(["CS 204", "", "9"]);
  });

  it("turns sheet rows into the CSV the importer already reads", () => {
    expect(rowsToCsv([["a,b", "c"], ["d", 'e"f']])).toBe('"a,b",c\nd,"e""f"');
  });

  it("refuses a file that is not an xlsx", async () => {
    await expect(readXlsxRows(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer)).rejects.toThrow();
  });
});
