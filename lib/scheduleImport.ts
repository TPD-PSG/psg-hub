// Reading a production schedule spreadsheet (11 Dec 2026), laid out like PSG's own: an optional
// INFO SHEET (title, venue, version, PM), then a tab per day with groups and roles across the top
// ("Action" heads the row), the date under them, then times, actions, crew numbers and notes. A
// heading such as "Haulage" starts the box under the day. Reads what's there; invents nothing.
import ExcelJS from "exceljs";
import { cleanTime, newId, type ScheduleColumn, type ScheduleRow } from "./scheduleGrid.ts";

export type ImportedDay = { date: string; noCalls: boolean; label: string | null; rows: ScheduleRow[]; extra: string | null; sheet: string };
export type ImportedSchedule = {
  title: string | null; venue: string | null; version: number | null; managerName: string | null; headerNotes: string | null;
  columns: ScheduleColumn[]; days: ImportedDay[]; skipped: string[];
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const TOTALS = /^(people on \(most at once\)|hours \(breaks included\))$/i;
const EXTRA_HEADING = /^(haulage|deliveries|transport|other info(rmation)?|additional info(rmation)?)\s*:?$/i;

/** A cell as plain text: formulas give their result, rich text its words, errors nothing. */
function text(cell: ExcelJS.Cell): string {
  const v = cell.value as unknown;
  if (v == null) return "";
  if (v instanceof Date) return "";
  if (typeof v === "object") {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: unknown; error?: unknown };
    if (o.richText) return o.richText.map(t => t.text).join("").trim();
    if (o.error) return "";
    if (o.result != null && typeof o.result !== "object") return String(o.result).trim();
    if (typeof o.text === "string") return o.text.trim();
    return "";
  }
  return String(v).trim();
}
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();

/** A time cell: an Excel time (a date on 30 Dec 1899, or a fraction of a day) or typed text. */
function timeOf(cell: ExcelJS.Cell): string | null {
  let v = cell.value as unknown;
  if (v && typeof v === "object" && !(v instanceof Date) && "result" in (v as object)) v = (v as { result: unknown }).result;
  if (v instanceof Date) {
    if (v.getUTCFullYear() > 1900) return null; // a real date, not a time
    return `${String(v.getUTCHours()).padStart(2, "0")}:${String(v.getUTCMinutes()).padStart(2, "0")}`;
  }
  if (typeof v === "number" && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440);
    return `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }
  return typeof v === "string" ? cleanTime(v) : null;
}

/** "Wed 26th August 2026", "26 Aug 2026" or a real date → "2026-08-26". */
export function dateOf(v: unknown, fallbackYear?: number): string | null {
  if (v instanceof Date && v.getUTCFullYear() > 1900) return v.toISOString().slice(0, 10);
  const m = String(v ?? "").match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,})\.?(?:\s+(\d{4}))?/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
  const year = m[3] ? Number(m[3]) : fallbackYear;
  const day = Number(m[1]);
  if (month < 0 || !year || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month, day));
  return d.getUTCMonth() === month ? d.toISOString().slice(0, 10) : null;
}

const numberOf = (cell: ExcelJS.Cell): number | null => {
  let v = cell.value as unknown;
  if (v && typeof v === "object" && "result" in (v as object)) v = (v as { result: unknown }).result;
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n !== 0 && Math.abs(n) <= 999 ? n : null;
};

export async function readScheduleWorkbook(buf: ArrayBuffer | Buffer): Promise<ImportedSchedule> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  const out: ImportedSchedule = { title: null, venue: null, version: null, managerName: null, headerNotes: null, columns: [], days: [], skipped: [] };
  const colByKey = new Map<string, ScheduleColumn>();
  const seenDates = new Set<string>();
  let year: number | undefined;

  const setInfo = (label: string, value: string) => {
    const l = label.toLowerCase();
    if (!value) return;
    if (/production title|^title$|^production$/.test(l)) out.title ??= value;
    else if (/^venue/.test(l)) out.venue ??= value;
    else if (/version/.test(l) || /production schedule/.test(l)) { const n = value.match(/\d+/); if (n) out.version ??= Number(n[0]); }
    else if (/production manager|^pm$/.test(l)) out.managerName ??= value;
  };

  for (const ws of wb.worksheets) {
    // The row of role labels: the last row near the top with "Action" in it
    let labelRow = 0, actionCol = 0;
    for (let r = 1; r <= Math.min(ws.rowCount, 25); r++) {
      ws.getRow(r).eachCell((c, col) => { if (/^action$/i.test(text(c))) { labelRow = r; actionCol = col; } });
    }
    if (!labelRow) {
      // An info sheet: label in one cell, value in the next
      ws.eachRow(row => row.eachCell((c, col) => { const l = text(c); if (l) setInfo(l, text(row.getCell(col + 1))); }));
      continue;
    }
    const timeCol = actionCol > 1 ? actionCol - 1 : actionCol;
    // Info and standing notes above the grid
    const notes: string[] = [];
    for (let r = 1; r < labelRow - 1; r++) {
      const row = ws.getRow(r);
      setInfo(text(row.getCell(timeCol)), text(row.getCell(actionCol)));
      row.eachCell((c, col) => { const t = text(c); if (col > actionCol && t.length > 25 && !notes.includes(t)) notes.push(t); });
    }
    if (notes.length && !out.headerNotes) out.headerNotes = notes.join("\n");

    // Roles between Action and Notes, under their groups in the row above
    const labels = ws.getRow(labelRow), groups = ws.getRow(labelRow - 1);
    let notesCol = 0;
    const sheetCols: { col: number; column: ScheduleColumn }[] = [];
    labels.eachCell((c, col) => { if (col > actionCol && /^notes?$/i.test(text(c))) notesCol = col; });
    const lastCol = notesCol || ws.columnCount + 1;
    for (let col = actionCol + 1; col < lastCol; col++) {
      const label = oneLine(text(labels.getCell(col)));
      if (!label) continue;
      const group = oneLine(text(groups.getCell(col))) || "Other";
      const key = `${group}|${label}`.toLowerCase();
      let column = colByKey.get(key);
      if (!column) { column = { id: newId("c"), group, label }; colByKey.set(key, column); out.columns.push(column); }
      sheetCols.push({ col, column });
    }

    // The date: the first date under the labels, else the tab's name
    let date: string | null = null, firstRow = labelRow + 1, dayTitle: string | null = null;
    for (let r = labelRow + 1; r <= Math.min(ws.rowCount, labelRow + 4) && !date; r++) {
      const c = ws.getRow(r).getCell(timeCol);
      date = dateOf(c.value instanceof Date ? c.value : text(c), year);
      if (date) {
        firstRow = r + 1;
        dayTitle = text(c).match(/\d{4}\s+-\s+(.+)$/)?.[1]?.trim() || null; // "… 2027 - Tech day 1", as the Hub writes it
      }
    }
    date ??= dateOf(ws.name, year);
    if (!date) { out.skipped.push(`${ws.name}: no date found`); continue; }
    if (seenDates.has(date)) { out.skipped.push(`${ws.name}: ${date} is already on another tab`); continue; }
    seenDates.add(date);
    year = Number(date.slice(0, 4));

    const rows: ScheduleRow[] = [];
    const extra: string[] = [];
    let inExtra = false;
    for (let r = firstRow; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const action = oneLine(text(row.getCell(actionCol)));
      const time = timeOf(row.getCell(timeCol));
      const note = notesCol ? oneLine(text(row.getCell(notesCol))) : "";
      const counts: Record<string, number> = {};
      for (const { col, column } of sheetCols) { const n = numberOf(row.getCell(col)); if (n != null) counts[column.id] = n; }
      if (!action && !time && !note && !Object.keys(counts).length) continue;
      if (TOTALS.test(action) && !time) continue; // the Hub's own totals lines, worked out again on import
      if (EXTRA_HEADING.test(action)) inExtra = true;
      if (inExtra) { extra.push([time, action, note].filter(Boolean).join(" ")); continue; }
      rows.push({ id: newId(), time, action, counts, note });
    }
    // A day with nothing but "No calls" on it
    const only = rows.length === 1 && !rows[0].time && !Object.keys(rows[0].counts).length ? rows[0] : null;
    if (only && /no calls?/i.test(only.action)) {
      out.days.push({ date, noCalls: true, label: only.action.charAt(0) + only.action.slice(1).toLowerCase(), rows: [], extra: extra.join("\n") || null, sheet: ws.name });
    } else {
      out.days.push({ date, noCalls: false, label: dayTitle, rows, extra: extra.join("\n") || null, sheet: ws.name });
    }
  }
  out.days.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}
