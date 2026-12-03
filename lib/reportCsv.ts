// A report table as CSV text (Rentals & Crew reports, 3 Dec 2026). Kept free of the browser and PDF code so tests can check it.
export type ReportTable = { title: string; columns: { label: string; right?: boolean }[]; rows: (string | number | null)[][]; total?: (string | number | null)[] };

/** CSV: numbers as plain numbers, text quoted when it needs to be; a leading = + - @ can't run as a formula. */
export function tableCsv(t: ReportTable) {
  const cell = (v: string | number | null) => {
    if (v == null) return "";
    if (typeof v === "number") return String(v);
    const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [t.columns.map(c => cell(c.label)), ...t.rows.map(r => r.map(cell)), ...(t.total ? [t.total.map(cell)] : [])].map(r => r.join(",")).join("\r\n");
}
