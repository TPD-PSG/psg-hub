// CSV files for spreadsheets (6 Dec 2026). A cell starting = + - @ would be read as a formula by
// Excel, so those get a ' in front; quotes, commas and line breaks are quoted the CSV way.
export function csvCell(v: unknown): string {
  if (v == null) return "";
  const raw = typeof v === "number" ? String(v) : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  const s = typeof v === "number" ? raw : /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A whole file: the header row, then each row. Windows line ends, and a BOM so Excel reads £ right. */
export function toCsv(header: string[], rows: unknown[][]) {
  return "﻿" + [header, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
