// Finance › Projections (12 Dec 2026): the rules for reading a projections workbook, free of the
// database and of Excel so tests can check them. A workbook arrives here as plain grids (each sheet a
// list of rows, each row a list of cell values, column A first).
//
// Cashflow tab: a "WC" row of week-commencing dates (one column a week); notes above it (which show
// lands which week); then section headings (RECEIPTS, OTHER RECEIPTS, PAYMENTS, INVESTMENTS, TAXES,
// DEBT SERVICING, COST OF GOODS, OPERATIONAL COSTS) and lines, income lines with an (old) code in A.
// Staff Salaries tab: a "Position" heading row, then role, name, company, office, salary, NIC, pension,
// and Wages / NIC / Pension for each month from April.
//
// Every line is matched to a Sage code by its NAME, never the workbook's own code: those are older than
// Sage's (4100 for Production Management, which Sage has as 4000) and can even clash (the Workshop's
// 4010 is its income; Sage's 4010 is Management Charges Receivable).

export type Cell = string | number | boolean | Date | null | undefined;
export type Grid = Cell[][];
export const SECTIONS = ["income", "other_in", "investment", "tax", "debt", "cost_of_sales", "overhead"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_LABELS: Record<Section, string> = {
  income: "Income", other_in: "Other money in", investment: "Investments", tax: "Taxes", debt: "Loans and finance",
  cost_of_sales: "Cost of sales", overhead: "Running costs",
};
export const dirOf = (s: Section): "in" | "out" => (s === "income" || s === "other_in" ? "in" : "out");

export type ReadLine = { row: number; section: Section; dir: "in" | "out"; label: string; workbookCode: string | null; amounts: number[]; total: number };
export type ReadNote = { label: string; week: number; text: string };
export type ReadStaff = { row: number; role: string; name: string | null; company: string | null; office: string | null; salary: number; nic: number | null; pension: number | null; months: boolean[] };
export type ReadWorkbook = { company: string | null; yearEnd: string; firstWeek: string; weeks: number; lines: ReadLine[]; notes: ReadNote[]; staff: ReadStaff[];
  /** the workbook's own first week when it wasn't the year's (its dates not moved on from another year, or not a Monday) */
  datesMoved?: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86400e3;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const isDate = (v: Cell): v is Date => v instanceof Date && !isNaN(+v);
const dayOf = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + (d.getUTCHours() >= 12 ? DAY : 0); // Excel times just before midnight round up
const text = (v: Cell) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const num = (v: Cell) => (typeof v === "number" && isFinite(v) ? v : 0);

/** A line's name tidied for matching: lower case, & as "and", no punctuation, single spaces. */
export const tidy = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
export const matchKey = (section: Section, label: string) => `${section}:${tidy(label)}`;

/** Which section a heading starts, or null when it isn't one. `out` = we're past the money coming in. */
function headingSection(h: string, out: boolean): Section | "payments" | null {
  const u = h.toUpperCase();
  if (/^PAYMENTS/.test(u)) return "payments";
  if (/OTHER RECEIPTS/.test(u)) return "other_in";
  if (/^RECEIPTS|^INCOME/.test(u)) return "income";
  if (/INVES/.test(u)) return out ? "investment" : "other_in"; // an investment coming IN (new shares) is other money in
  if (/TAX/.test(u)) return "tax";
  if (/DEBT|LOAN|FINANCE/.test(u)) return "debt";
  if (/COST OF (GOODS|SALES)/.test(u)) return "cost_of_sales";
  if (/OPERATIONAL|OVERHEAD|ADMIN|RUNNING/.test(u)) return "overhead";
  return null;
}
const isHeadingText = (s: string) => s.length >= 4 && /[A-Z]{4}/.test(s) && s === s.toUpperCase() && !/\d{3,}/.test(s);

/** The Cashflow tab read into lines, week dates and notes. */
export function readCashflow(g: Grid): { firstWeek: string; weeks: number; lines: ReadLine[]; notes: ReadNote[]; yearHint: string | null; company: string | null } | { error: string } {
  // The week row: "WC" in it, then a run of dates a week apart
  let wr = -1, c0 = -1;
  for (let r = 0; r < Math.min(g.length, 40) && wr < 0; r++) {
    const row = g[r] ?? [];
    for (let c = 0; c < row.length - 3; c++) {
      if (isDate(row[c]) && isDate(row[c + 1]) && isDate(row[c + 2]) && Math.abs(dayOf(row[c + 1] as Date) - dayOf(row[c] as Date) - 7 * DAY) < DAY && row.some(v => text(v).toUpperCase() === "WC")) { wr = r; c0 = c; break; }
    }
  }
  if (wr < 0) return { error: "Couldn't find the row of week dates (the one marked WC) on the Cashflow tab" };
  const wrow = g[wr];
  let n = 0;
  while (isDate(wrow[c0 + n])) n++;
  const firstWeek = iso(dayOf(wrow[c0] as Date));
  const cols = Array.from({ length: n }, (_, i) => c0 + i);

  // Notes above the week row: a label in a column before the weeks, then text in week columns
  const notes: ReadNote[] = [];
  for (let r = 0; r < wr; r++) {
    const row = g[r] ?? [];
    const label = row.slice(1, c0).map(text).find(t => t && t.toUpperCase() !== "NOTE" && !/FORECAST|^YE /i.test(t)) ?? "";
    if (!label) continue;
    cols.forEach((c, i) => { const t = text(row[c]); if (t && !/^\d+(\.\d+)?$/.test(t)) notes.push({ label, week: i, text: t }); });
  }

  const lines: ReadLine[] = [];
  let section: Section | null = null, out = false;
  for (let r = wr + 1; r < g.length; r++) {
    const row = g[r] ?? [];
    const a = text(row[0]), b = text(row[1]);
    if (/surplus|deficit|opening cash|closing cash/i.test(a) || /surplus|deficit/i.test(b)) break;
    if (/^TOTAL/i.test(a) || /^TOTAL/i.test(b)) { if (/RECEIPTS/i.test(a + b)) out = true; continue; }
    const vals = cols.map(c => num(row[c]));
    const anyNum = cols.some(c => typeof row[c] === "number" && row[c] !== 0);
    const head = [a, b].find(t => t && isNaN(Number(t)) && isHeadingText(t));
    if (head && !anyNum) {
      const s = headingSection(head, out);
      if (s === "payments") { out = true; section = null; }
      else if (s) section = s;
      continue;
    }
    const label = b || (a && isNaN(Number(a)) ? a : "");
    if (!label || label === "0" || !section) continue;
    const code = a && /^\d{3,5}$/.test(a) ? a : null;
    const amounts = vals.map(r2);
    lines.push({ row: r + 1, section, dir: dirOf(section), label: label.replace(/\s+/g, " "), workbookCode: code, amounts, total: r2(amounts.reduce((x, y) => x + y, 0)) });
  }
  if (!lines.length) return { error: "Found the weeks but no lines under RECEIPTS or PAYMENTS on the Cashflow tab" };

  const top = g.slice(0, wr).flat().map(text);
  const yearHint = top.find(t => /^YE\s/i.test(t)) ?? null;
  const company = text(g[0]?.[0]) || null;
  return { firstWeek, weeks: n, lines, notes, yearHint, company };
}

/** The Staff Salaries tab: one row per role, with the months they're paid (April first). */
export function readStaff(g: Grid): ReadStaff[] {
  const hr = g.findIndex(row => text(row?.[0]).toLowerCase() === "position");
  if (hr < 0) return [];
  const head = g[hr].map(text);
  const wageCols = head.map((h, i) => (h.toLowerCase() === "wages" ? i : -1)).filter(i => i >= 0).slice(0, 12);
  const col = (name: RegExp) => head.findIndex(h => name.test(h));
  const cName = col(/name/i), cCo = col(/company/i), cOff = col(/office/i), cSal = col(/salary/i), cNic = col(/^nic/i), cPen = col(/^pension/i);
  const out: ReadStaff[] = [];
  for (let r = hr + 1; r < g.length; r++) {
    const row = g[r] ?? [];
    const role = text(row[0]).replace(/\s+/g, " ");
    const salary = num(row[cSal]);
    if (!role || salary <= 0) continue;
    const months = Array.from({ length: 12 }, (_, i) => wageCols[i] != null && num(row[wageCols[i]]) > 0);
    out.push({
      row: r + 1, role, name: cName >= 0 ? text(row[cName]) || null : null, company: cCo >= 0 ? text(row[cCo]) || null : null,
      office: cOff >= 0 ? text(row[cOff]) || null : null, salary: r2(salary),
      nic: cNic >= 0 && typeof row[cNic] === "number" ? r2(num(row[cNic])) : null, pension: cPen >= 0 && typeof row[cPen] === "number" ? r2(num(row[cPen])) : null, months,
    });
  }
  return out;
}

/** The year end (31 March) a workbook is for: from the Cashflow tab's name ("Cashflow 31-03-27"),
 *  its "YE 31 MARCH 2027" heading, else the 31 March after its first week. */
export function yearEndOf(sheetName: string, yearHint: string | null, firstWeek: string): string {
  const m = sheetName.match(/(\d{1,2})-(\d{1,2})-(\d{2,4})/);
  if (m) { const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]); return iso(Date.UTC(y, Number(m[2]) - 1, Number(m[1]))); }
  const h = yearHint?.match(/(20\d\d)/);
  if (h) return `${h[1]}-03-31`;
  const d = new Date(firstWeek + "T00:00:00Z");
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  return `${y}-03-31`;
}

/** The year's first week: the Monday on or before the day after the year before's end (1 April). */
export function yearFirstMonday(yearEnd: string): string {
  const e = new Date(yearEnd + "T00:00:00Z");
  const start = Date.UTC(e.getUTCFullYear() - 1, e.getUTCMonth(), e.getUTCDate() + 1);
  const dow = (new Date(start).getUTCDay() + 6) % 7; // 0 = Monday
  return iso(start - dow * 86400000);
}

/** The whole workbook (sheets by name) read for import. */
export function readWorkbook(sheets: { name: string; grid: Grid }[]): ReadWorkbook | { error: string } {
  const cf = sheets.find(s => /^cash\s*flow/i.test(s.name.trim()));
  if (!cf) return { error: "This workbook has no Cashflow tab. Choose a projections workbook (with Cashflow and Staff Salaries tabs)." };
  const c = readCashflow(cf.grid);
  if ("error" in c) return c;
  const st = sheets.find(s => /staff/i.test(s.name));
  const yearEnd = yearEndOf(cf.name, c.yearHint, c.firstWeek);
  // 14 Dec 2026: real workbooks copied from another year kept that year's week dates (and one started on a
  // Friday). The year (from the tab's name) is right, so the weeks start on the year's own first Monday.
  const want = yearFirstMonday(yearEnd);
  const moved = c.firstWeek !== want ? c.firstWeek : undefined;
  return { company: c.company, yearEnd, firstWeek: want, weeks: c.weeks, lines: c.lines, notes: c.notes, staff: st ? readStaff(st.grid) : [], ...(moved ? { datesMoved: moved } : {}) };
}

/** "V8" from a file name like "… Projections 31-03-27 V8.xlsx". */
export const versionLabelOf = (fileName: string) => fileName.match(/\bV(\d{1,3})\b/i)?.[0].toUpperCase() ?? null;

// ── Matching to Sage codes ──────────────────────────────────────────────────────────────
// Lines the workbooks use, with the Sage code they belong on. `sure: false` = a sensible guess Finance
// should confirm. A section prefix ("income:") only applies to that section.
const KNOWN: [string, string, boolean][] = [
  ["income:production management", "4000", true], ["income:retained production management", "4001", true], ["income:production management onsite rates", "4000", false],
  ["income:production staffing", "4008", true], ["income:local crewing", "4007", true], ["income:staffing expenses", "4906", false],
  ["income:event management", "4002", true], ["income:event producing", "4003", true],
  ["income:production rental income", "4051", true], ["income:equipment rental income", "4051", true], ["income:production sales income", "4050", true],
  ["income:storage", "4009", true], ["income:intercompany management fee", "4010", true], ["income:tws intercompany management fee", "4010", true],
  ["income:workshop income", "4004", true], ["income:set electrics income", "4005", true], ["income:cnc cutting income", "4006", true],
  ["income:workshop staffing income", "4008", false], ["income:expenses", "4906", false],
  ["other_in:grant income", "4900", false], ["other_in:bank loan", "2300", true], ["other_in:revolving credit facility", "2300", true],
  ["other_in:vat rebate", "2202", true], ["other_in:medialease hire purchase", "2310", true], ["other_in:theatre tax relief", "4900", false],
  ["other_in:refunds", "4900", false], ["other_in:property deposit return", "1102", true],
  ["investment:equipment invesmtent", "0020", true], ["investment:equipment investment", "0020", true], ["investment:vehicle purchases", "0050", true],
  ["investment:office purchases", "0030", true], ["investment:warehouse purchases", "0020", false], ["investment:workshop purchases", "0020", false],
  ["investment:building improvements", "0011", false],
  ["tax:corporation tax", "2110", true], ["tax:vat", "2202", true],
  ["debt:equipment investment medialease", "2310", true], ["debt:revolving credit facility", "2300", true], ["debt:bank loan", "2300", true],
  ["cost_of_sales:production management services", "6010", false], ["cost_of_sales:production staffing", "6010", true], ["cost_of_sales:local crewing", "6010", true],
  ["cost_of_sales:workshop material cog", "5000", true], ["cost_of_sales:set electrics cog", "5000", false], ["cost_of_sales:sales cog", "5000", false], ["cost_of_sales:storage cog", "5002", false],
  ["office purchases consumables", "7502", false], ["office purchases", "7502", false], ["office purchases it installation", "7552", false],
  ["office purchases kitchen running", "8205", false], ["accountancy fees", "7602", true], ["bank charges", "7901", true],
  ["computer running costs equipment", "7552", true], ["computer running costs software", "7606", true],
  ["sage accounting", "7606", false], ["sage payroll", "7606", false], ["sage hr", "7606", false], ["flex rental management", "7606", false], ["microsoft", "7606", false], ["basecamp", "7606", false], ["b online", "7606", false], ["staff freelance labour", "6010", false],
  ["directors wages", "7001", true], ["directors ni costs", "7012", true], ["directors pension costs", "7007", true],
  ["staff wages", "7003", true], ["staff ni costs employers", "7006", true], ["staff pension costs", "7007", true],
  ["staff touring bonus inc wages ni and pension", "7003", false], ["staff zero hours warehouse events team", "7005", false],
  ["hospitality entertaining", "7403", true], ["hospitality internal parties", "8205", false], ["insurance", "8204", true],
  ["legal and professional costs", "7600", false], ["inter company management charge", "7605", true],
  ["marketing management", "6201", false], ["marketing budget", "6201", false], ["production dept marketing", "6201", false],
  ["rentals sales marketing", "6201", false], ["workshop marketing", "6201", false],
  ["telephone", "7550", true], ["printing postage", "7500", false], ["recruitment costs", "7008", true], ["rental property deposits", "1102", false],
  ["rent london", "7100", true], ["rent stoke on trent", "7100", true], ["rent service charge", "7803", false], ["rent business rates", "7103", true],
  ["staff welfare", "8205", false], ["sundry expenses", "8250", true], ["travel expenses", "7400", true],
  ["utilities internet", "7551", true], ["utilities power heat", "7200", false], ["website hosting annual cost", "7606", false],
];
const KNOWN_MAP = new Map(KNOWN.map(([k, code, sure]) => [k, { code, sure }]));
const STOP = new Set(["income", "costs", "cost", "the", "and", "of", "a", "for", "inc", "fee", "fees", "purchases", "expenses"]);
const words = (s: string) => new Set(tidy(s).split(" ").filter(w => w && !STOP.has(w)));
/** Which Sage codes suit a section (so "Rent" running costs don't land on "Rent Income"). */
export function codeFits(section: Section, code: string): boolean {
  const n = Number(code);
  if (section === "income") return n >= 4000 && n < 5000;
  if (section === "cost_of_sales") return n >= 5000 && n < 7000;
  if (section === "overhead") return (n >= 6000 && n < 9000) || code === "1102";
  if (section === "investment") return n < 1000;
  if (section === "tax" || section === "debt") return n >= 2000 && n < 3000;
  return true;
}

export type Suggestion = { code: string | null; how: "remembered" | "name" | "guess" | "none" };

/** The Sage code to suggest for a line: what Finance chose last time, else the known list, else the
 *  Sage name sharing most words with it. Codes no longer on the list are never suggested. */
export function suggestCode(line: { section: Section; label: string }, nominals: { code: string; name: string }[], remembered: Map<string, string>): Suggestion {
  const have = new Set(nominals.map(n => n.code));
  const rem = remembered.get(matchKey(line.section, line.label));
  if (rem && have.has(rem)) return { code: rem, how: "remembered" };
  const t = tidy(line.label);
  const k = KNOWN_MAP.get(`${line.section}:${t}`) ?? KNOWN_MAP.get(t);
  if (k && have.has(k.code) && codeFits(line.section, k.code)) return { code: k.code, how: k.sure ? "name" : "guess" };
  // the same name in Sage
  const same = nominals.find(n => tidy(n.name) === t && codeFits(line.section, n.code));
  if (same) return { code: same.code, how: "name" };
  const a = words(line.label);
  let best: { code: string; score: number } | null = null;
  for (const n of nominals) {
    if (!codeFits(line.section, n.code)) continue;
    const b = words(n.name);
    if (!a.size || !b.size) continue;
    let both = 0;
    for (const w of a) if (b.has(w)) both++;
    const score = (2 * both) / (a.size + b.size);
    if (score > (best?.score ?? 0)) best = { code: n.code, score };
  }
  return best && best.score >= 0.5 ? { code: best.code, how: "guess" } : { code: null, how: "none" };
}

/** Whether a line's amounts carry VAT, from its Sage code: not wages, NI, pensions, rates, insurance,
 *  bank charges and interest, tax, loans or deposits. */
export function vatFor(section: Section, code: string): boolean {
  const n = Number(code);
  if (section === "tax" || section === "debt") return false;
  if (n < 2000 && n >= 1000) return false; // deposits and other balance-sheet money
  if (n >= 2000 && n < 4000) return false;
  if (n >= 7000 && n <= 7012) return false;
  if (code === "7103" || code === "8204" || (n >= 7900 && n <= 7908)) return false;
  if (code === "4900") return false;
  return true;
}

/** Workbook NIC worked out on the rule before April 2025 (13.8% above £9,100 a year): it'll be worked
 *  out again on today's rates. */
export const oldNiRate = (s: { salary: number; nic: number | null }) => s.nic != null && s.nic > 0 && Math.abs(s.nic - Math.max(0, s.salary - 9100) * 0.138) < 2;

/** A company name tidied for matching ("THE WORKSHOP STOKE LIMITED" ~ "The Workshop Stoke"). */
export const tidyCompany = (s: string) => tidy(s).replace(/\b(the|ltd|limited|plc|llp)\b/g, " ").replace(/\s+/g, " ").trim();
/** The company a workbook is for, by name, among those that keep their own books. */
export function guessCompany(name: string | null, companies: { id: number; name: string; shortName: string | null }[]): number | null {
  if (!name) return null;
  const t = tidyCompany(name);
  const hit = companies.find(c => tidyCompany(c.name) === t || (c.shortName && tidyCompany(c.shortName) === t))
    ?? companies.find(c => { const n = tidyCompany(c.name); return n.length > 3 && (t.includes(n) || n.includes(t)); });
  return hit?.id ?? null;
}

/** The part of the company a line belongs to by default: rentals, crew and storage income (and the crew
 *  it pays) to Rental/Crew when the company has one, everything else to the company itself. */
const RENTAL_CODES = new Set(["4051", "4050", "4009", "4007", "4008", "6010"]);
export function defaultPart(code: string | null, holderId: number, members: { id: number; name: string }[]): number {
  if (code && RENTAL_CODES.has(code)) { const r = members.find(m => m.id !== holderId && /rental|crew/i.test(m.name)); if (r) return r.id; }
  return holderId;
}
