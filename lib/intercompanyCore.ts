// Inter-company charges (11 Dec 2026): the plain rules, no database, so tests call them directly.
// PSG and TWS charge each other each month from set rules; see docs/INTERCOMPANY_PLAN.md.

// Apps development stage 7 (15 Dec 2026): a third company, Ticketnest Ltd ("TKN"). PSG charges each of the others in
// its own pair of months: PSG ↔ TWS (as before) and PSG ↔ Ticketnest Ltd. "partner" is the other company of a pair.
export type Co = "PSG" | "TWS" | "TKN";
export type Partner = "TWS" | "TKN";
export const COS: Co[] = ["PSG", "TWS", "TKN"];
export const PARTNERS: Partner[] = ["TWS", "TKN"];
export const goodPartner = (p: unknown): p is Partner => p === "TWS" || p === "TKN";
/** A partner from a query or body; anything else is TWS, as every month was before stage 7. */
export const readPartner = (p: unknown): Partner => (goodPartner(p) ? p : "TWS");
/** The other company of the pair. */
export const other = (c: Co, partner: Partner = "TWS"): Co => (c === "PSG" ? partner : "PSG");
export const CO_NAME: Record<Co, string> = { PSG: "Production Solutions Group", TWS: "The Workshop Stoke", TKN: "Ticketnest Ltd" };
export const CO_SHORT: Record<Co, string> = { PSG: "PSG", TWS: "TWS", TKN: "Ticketnest" };

export type RuleKind = "staff" | "mgmt" | "fixed" | "storage" | "bill" | "ads" | "mkt_team" | "mkt_tool" | "dev";
export const RULE_KINDS: RuleKind[] = ["staff", "mgmt", "fixed", "storage", "bill", "ads", "mkt_team", "mkt_tool", "dev"];

/** What each kind of rule needs, in words for the page. */
export const KIND_INFO: Record<RuleKind, { label: string; group: "staff" | "fixed" | "marketing" | "bills" | "dev"; amount?: string; percent?: boolean; match?: boolean; brand?: boolean; app?: boolean }> = {
  staff: { label: "Shared person", group: "staff", amount: "Monthly cost (salary, NI, pension)", percent: true },
  mgmt: { label: "Directors' management time", group: "staff", amount: "Agreed amount a month" },
  fixed: { label: "Fixed amount", group: "fixed", amount: "Amount a month" },
  storage: { label: "Storage", group: "fixed", amount: "Amount a month" },
  bill: { label: "Bill split by %", group: "bills", percent: true, match: true },
  ads: { label: "Ads (actual spend)", group: "marketing", brand: true },
  mkt_team: { label: "Marketing person", group: "marketing", amount: "Monthly cost (salary, NI, pension)", percent: true },
  mkt_tool: { label: "Marketing tools", group: "marketing", percent: true, match: true },
  // build weeks on the Apps dev schedule × the weekly rate (amount); no rate yet = nothing charged
  dev: { label: "Build weeks", group: "dev", amount: "Weekly rate", app: true },
};

export const GROUPS: { key: "staff" | "fixed" | "marketing" | "bills" | "dev"; title: string; blurb: string }[] = [
  { key: "staff", title: "Shared staff and management time", blurb: "A fixed % of each shared person's monthly cost (salary, NI, pension), charged by the company that employs them to the other. Management time is an agreed amount a month." },
  { key: "fixed", title: "Fixed amounts", blurb: "The same amount every month until it's changed." },
  { key: "marketing", title: "Marketing", blurb: "Ads are charged at what was actually spent for the brand in the Marketing section. The marketing person and tools are a fixed % split." },
  { key: "bills", title: "Bills split by %", blurb: "When a matching bill comes in (filed in the Hub, or from a Sage upload), the other company's share is added to that month." },
  { key: "dev", title: "App build time", blurb: "Each week the Apps dev schedule shows as planned (solid) for the app is one build week, charged at the weekly rate to the company that owns the app. Pencilled weeks don't count. No weekly rate yet = nothing charged." },
];

export type RuleInput = {
  kind: RuleKind; name: string; detail: string | null; from: Co; partner: Partner; appKey: string | null;
  amount: number | null; percent: number | null; supplierId: number | null; matchText: string | null; brandId: number | null;
  vatRate: number; salesNominal: string | null; purchaseNominal: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown): number | null | "bad" => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,%\s]/g, ""));
  return Number.isFinite(n) ? n : "bad";
};
const code = (v: unknown): string | null | "bad" => {
  const s = str(v, 20);
  if (!s) return null;
  return /^\d{4,8}$/.test(s) ? s : "bad";
};

/** Checks a rule from the page. VAT defaults to 20% (Toby, 11 Dec 2026). */
export function readRule(b: Record<string, unknown>, keep?: Partial<RuleInput>): RuleInput | { error: string } {
  const kind = (b.kind ?? keep?.kind) as RuleKind;
  if (!RULE_KINDS.includes(kind)) return { error: "Pick what kind of charge this is" };
  const info = KIND_INFO[kind];
  const name = str(b.name ?? keep?.name, 120);
  if (!name) return { error: "Give the charge a name" };
  const pv = b.partner ?? keep?.partner ?? "TWS";
  if (!goodPartner(pv)) return { error: "Say which company it's between PSG and" };
  const partner = pv;
  const from = (b.from ?? keep?.from ?? "PSG") as Co;
  if (from !== "PSG" && from !== partner) return { error: "Say which company charges" };
  const amount = num(b.amount !== undefined ? b.amount : keep?.amount);
  if (amount === "bad" || (amount != null && amount < 0)) return { error: "The amount must be a number of pounds, 0 or more" };
  // build weeks may wait for their weekly rate: nothing is charged until there is one
  if (info.amount && amount == null && kind !== "dev") return { error: `Fill in the ${info.amount.toLowerCase()}` };
  const appKey = info.app ? str(b.appKey !== undefined ? b.appKey : keep?.appKey, 60) : null;
  if (info.app && (!appKey || !/^[a-z0-9-]+$/.test(appKey))) return { error: "Pick the app whose build weeks are charged" };
  const percent = num(b.percent !== undefined ? b.percent : keep?.percent);
  if (percent === "bad" || (percent != null && (percent < 0 || percent > 100))) return { error: "The share must be a % between 0 and 100" };
  if (info.percent && percent == null) return { error: "Fill in the share charged, as a %" };
  const supplierId = num(b.supplierId !== undefined ? b.supplierId : keep?.supplierId);
  const matchText = str(b.matchText !== undefined ? b.matchText : keep?.matchText, 120);
  if (info.match && (supplierId == null || supplierId === "bad") && !matchText) return { error: "Pick the supplier, or type the name its bills come under" };
  const brandId = num(b.brandId !== undefined ? b.brandId : keep?.brandId);
  if (info.brand && (brandId == null || brandId === "bad")) return { error: "Pick the Marketing brand whose ad spend is charged" };
  const vat = num(b.vatRate !== undefined ? b.vatRate : keep?.vatRate ?? 20);
  if (vat === "bad" || vat == null || ![0, 5, 20].includes(vat)) return { error: "VAT must be 20%, 5% or 0%" };
  const salesNominal = code(b.salesNominal !== undefined ? b.salesNominal : keep?.salesNominal);
  const purchaseNominal = code(b.purchaseNominal !== undefined ? b.purchaseNominal : keep?.purchaseNominal);
  if (salesNominal === "bad" || purchaseNominal === "bad") return { error: "Sage nominal codes are 4 to 8 digits" };
  return {
    kind, name, detail: str(b.detail !== undefined ? b.detail : keep?.detail, 200), from, partner, appKey,
    amount: info.amount && amount != null ? r2(amount) : null, percent: info.percent ? r2(percent!) : null,
    supplierId: info.match && typeof supplierId === "number" ? supplierId : null,
    matchText: info.match ? matchText : null,
    brandId: info.brand && typeof brandId === "number" ? brandId : null,
    vatRate: vat, salesNominal, purchaseNominal,
  };
}

const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The rule's terms in a line, e.g. "40% of £3,000.00 a month" or "60% of each bill". */
export function ruleTerms(r: Pick<RuleInput, "kind" | "amount" | "percent">): string {
  switch (r.kind) {
    case "staff": case "mkt_team": return `${r.percent ?? 0}% of ${money(r.amount ?? 0)} a month`;
    case "mgmt": case "fixed": case "storage": return `${money(r.amount ?? 0)} a month`;
    case "bill": case "mkt_tool": return `${r.percent ?? 0}% of each bill`;
    case "ads": return "Actual spend";
    case "dev": return r.amount == null ? "No weekly rate yet: nothing charged" : `${money(r.amount)} a build week`;
  }
}

/** What a rule comes to each month when it's a set amount (null = it depends on bills or spend). */
export function monthlyAmount(r: Pick<RuleInput, "kind" | "amount" | "percent">): number | null {
  if (r.kind === "staff" || r.kind === "mkt_team") return r2(((r.amount ?? 0) * (r.percent ?? 0)) / 100);
  if (r.kind === "mgmt" || r.kind === "fixed" || r.kind === "storage") return r2(r.amount ?? 0);
  return null;
}

const LABELS: Partial<Record<keyof RuleInput, string>> = {
  name: "name", detail: "details", from: "who charges", partner: "between PSG and", appKey: "app", amount: "amount", percent: "share", supplierId: "supplier",
  matchText: "bill name", brandId: "brand", vatRate: "VAT", salesNominal: "sales code", purchaseNominal: "purchase code",
};
const show = (k: keyof RuleInput, v: unknown) =>
  v == null || v === "" ? "none" : k === "amount" ? money(Number(v)) : k === "percent" || k === "vatRate" ? `${v}%` : String(v);

/** A dated change in words: "share 40% → 35%; amount £3,000.00 → £3,200.00". Empty when nothing changed. */
export function changeText(before: Partial<RuleInput>, after: Partial<RuleInput>, names: { supplier?: (id: number | null | undefined) => string; brand?: (id: number | null | undefined) => string } = {}): string {
  const parts: string[] = [];
  for (const k of Object.keys(LABELS) as (keyof RuleInput)[]) {
    const a = before[k] ?? null, b = after[k] ?? null;
    if (a === b) continue;
    const f = (v: unknown) => (k === "supplierId" && names.supplier ? names.supplier(v as number) : k === "brandId" && names.brand ? names.brand(v as number) : show(k, v));
    parts.push(`${LABELS[k]} ${f(a)} → ${f(b)}`);
  }
  return parts.join("; ");
}

/** A list of user ids from JSON, numbers only. */
export function idList(raw: unknown): number[] {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return []; } }
  return Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))] : [];
}

// ── Months (stage 2) ─────────────────────────────────────────────────────────

/** Month statuses that can still change. */
export const EDITABLE = new Set(["draft"]);

const ukYm = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" });
/** The UK month a moment falls in, "YYYY-MM". */
export const ukMonth = (now: Date = new Date()) => ukYm.format(now).slice(0, 7);
export const goodMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
/** "2026-12" → "December 2026". */
export const monthName = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export type LineCalc = { base: number | null; percent: number | null; net: number; vat: number };
/** A line's money: the share of the base (or the amount itself), and VAT on it, to the penny. */
export function calcLine(base: number | null, percent: number | null, vatRate: number): LineCalc {
  const net = r2(percent == null ? base ?? 0 : ((base ?? 0) * percent) / 100);
  return { base: base == null ? null : r2(base), percent, net, vat: r2((net * vatRate) / 100) };
}

/** The line a set-amount rule makes on a month (bill and ads rules add lines as bills and spend come in). */
export function ruleLine(r: Pick<RuleInput, "kind" | "name" | "detail" | "from" | "amount" | "percent" | "vatRate" | "salesNominal" | "purchaseNominal"> & { id: number }) {
  if (monthlyAmount(r) == null) return null;
  const pct = r.kind === "staff" || r.kind === "mkt_team" ? r.percent : null;
  const c = calcLine(r.amount ?? 0, pct, r.vatRate);
  return {
    ruleId: r.id, kind: r.kind, from: r.from, name: r.name, detail: r.detail ?? null, ...c, vatRate: r.vatRate,
    salesNominal: r.salesNominal ?? null, purchaseNominal: r.purchaseNominal ?? null, source: "rule", sourceKey: `rule:${r.id}`, sourceId: r.id,
  };
}

/** The Mondays ("YYYY-MM-DD") of the weeks that start in a month. A build week belongs to the month its Monday is in. */
export const weeksIn = (month: string, mondays: string[]) => [...new Set(mondays.filter(w => w.startsWith(month + "-")))].sort();

/** The line a dev rule makes on a month: its build weeks × the weekly rate. None without a rate or weeks. */
export function devLine(r: { id: number; kind: string; name: string; from: string; amount: number | null; vatRate: number; salesNominal: string | null; purchaseNominal: string | null; appKey: string | null }, weeks: string[], appName?: string) {
  if (r.kind !== "dev" || r.amount == null || r.amount <= 0 || !weeks.length) return null;
  const net = r2(weeks.length * r.amount);
  const wc = weeks.map(w => new Date(`${w}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })).join(", ");
  return {
    ruleId: r.id, kind: "dev", from: r.from, name: r.name,
    detail: `${appName ?? r.appKey}: ${weeks.length} build week${weeks.length === 1 ? "" : "s"} × ${money(r.amount)} (w/c ${wc})`.slice(0, 200),
    base: r2(r.amount), percent: null, net, vat: r2((net * r.vatRate) / 100), vatRate: r.vatRate,
    salesNominal: r.salesNominal ?? null, purchaseNominal: r.purchaseNominal ?? null, source: "dev", sourceKey: `dev:${r.id}`, sourceId: r.id,
  };
}

export type Side = { net: number; vat: number; gross: number; count: number };
/** tws = the other company's side of the pair, whichever it is (TWS or Ticketnest Ltd) */
export type Totals = { psg: Side; tws: Side; owes: Co | null; netDue: number };
/** Both ways' totals and the net: who owes whom, after the two invoices are set against each other. */
export function totals(lines: { from: string; net: number; vat: number; excluded?: boolean }[], partner: Partner = "TWS"): Totals {
  const side = (c: Co): Side => {
    const ls = lines.filter(l => l.from === c && !l.excluded);
    const net = r2(ls.reduce((s, l) => s + l.net, 0)), vat = r2(ls.reduce((s, l) => s + l.vat, 0));
    return { net, vat, gross: r2(net + vat), count: ls.length };
  };
  const psg = side("PSG"), tws = side(partner);
  const diff = r2(psg.gross - tws.gross);
  return { psg, tws, owes: diff > 0 ? partner : diff < 0 ? "PSG" : null, netDue: Math.abs(diff) };
}

// ── Feeds (stage 3) ──────────────────────────────────────────────────────────

/** "2026-12" → "2026-11". */
export function prevMonth(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
}

const key = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/&/g, "and").replace(/\b(ltd|limited|plc|llp|the)\b/g, "").replace(/[^a-z0-9]/g, "");
/** Does a bill belong to a bill rule? Its supplier is the rule's, or its supplier name (or Sage account
 *  code) starts with the name the rule's bills come under, ignoring case, "Ltd" and punctuation. */
export function billMatches(rule: { supplierId: number | null; matchText: string | null }, bill: { supplierId?: number | null; name?: string | null; account?: string | null }) {
  if (rule.supplierId != null && bill.supplierId === rule.supplierId) return true;
  const m = key(rule.matchText);
  if (!m) return false;
  return key(bill.name).startsWith(m) || (!!bill.account && key(bill.account) === m);
}

export type SageBill = { line: number; type: string | null; account: string | null; name: string | null; date: string | null; reference: string | null; details: string | null; net: number };
const ALIASES: Record<string, string[]> = {
  type: ["type", "tran type", "transaction type"],
  account: ["account reference", "account ref", "a/c ref", "a/c", "account", "supplier account", "account code"],
  name: ["account name", "supplier name", "supplier", "name", "company"],
  date: ["date", "invoice date", "transaction date"],
  reference: ["reference", "ref", "invoice number", "invoice no", "inv ref"],
  details: ["details", "description", "narrative"],
  net: ["net amount", "net", "amount", "net value"],
};
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Reads a CSV of bills exported from Sage (e.g. the audit trail, or a supplier activity report). Only
 *  purchase invoices and credits are kept when there's a Type column; credits count as minus. */
export function readSageBills(rows: string[][]): { bills: SageBill[]; skipped: number } | { error: string } {
  if (rows.length < 2) return { error: "That file has no bills in it. Export them from Sage as a CSV, with the headings row." };
  const head = rows[0].map(h => squash(h));
  const col: Partial<Record<keyof typeof ALIASES, number>> = {};
  for (const [k, names] of Object.entries(ALIASES)) {
    const i = names.map(squash).map(n => head.indexOf(n)).find(i => i >= 0);
    if (i != null) col[k] = i;
  }
  if (col.net == null) return { error: "That file has no net amount column. It needs one called Net Amount (or Net)." };
  if (col.account == null && col.name == null) return { error: "That file has no supplier column. It needs Account Reference or Supplier." };
  const bills: SageBill[] = [];
  let skipped = 0;
  rows.slice(1).forEach((r, i) => {
    const get = (k: keyof typeof ALIASES) => (col[k] == null ? null : (r[col[k]!] ?? "").trim() || null);
    if (r.every(c => !c.trim())) return;
    const type = get("type")?.toUpperCase() ?? null;
    if (type && !["PI", "PC"].includes(type)) { skipped++; return; }
    const n = Number((get("net") ?? "").replace(/[£,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
    if (!Number.isFinite(n) || n === 0) { skipped++; return; }
    bills.push({ line: i + 2, type, account: get("account"), name: get("name"), date: get("date"), reference: get("reference"), details: get("details"), net: r2(type === "PC" ? -Math.abs(n) : n) });
  });
  return { bills, skipped };
}

/** "01/12/2026" or "2026-12-01" → a Date (noon UTC), else null. */
export function readDay(s: string | null) {
  if (!s) return null;
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]), 12)); }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)) : null;
}
