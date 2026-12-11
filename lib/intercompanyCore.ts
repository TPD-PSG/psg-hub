// Inter-company charges (11 Dec 2026): the plain rules, no database, so tests call them directly.
// PSG and TWS charge each other each month from set rules; see docs/INTERCOMPANY_PLAN.md.

export type Co = "PSG" | "TWS";
export const COS: Co[] = ["PSG", "TWS"];
export const other = (c: Co): Co => (c === "PSG" ? "TWS" : "PSG");

export type RuleKind = "staff" | "mgmt" | "fixed" | "storage" | "bill" | "ads" | "mkt_team" | "mkt_tool";
export const RULE_KINDS: RuleKind[] = ["staff", "mgmt", "fixed", "storage", "bill", "ads", "mkt_team", "mkt_tool"];

/** What each kind of rule needs, in words for the page. */
export const KIND_INFO: Record<RuleKind, { label: string; group: "staff" | "fixed" | "marketing" | "bills"; amount?: string; percent?: boolean; match?: boolean; brand?: boolean }> = {
  staff: { label: "Shared person", group: "staff", amount: "Monthly cost (salary, NI, pension)", percent: true },
  mgmt: { label: "Directors' management time", group: "staff", amount: "Agreed amount a month" },
  fixed: { label: "Fixed amount", group: "fixed", amount: "Amount a month" },
  storage: { label: "Storage", group: "fixed", amount: "Amount a month" },
  bill: { label: "Bill split by %", group: "bills", percent: true, match: true },
  ads: { label: "Ads (actual spend)", group: "marketing", brand: true },
  mkt_team: { label: "Marketing person", group: "marketing", amount: "Monthly cost (salary, NI, pension)", percent: true },
  mkt_tool: { label: "Marketing tools", group: "marketing", percent: true, match: true },
};

export const GROUPS: { key: "staff" | "fixed" | "marketing" | "bills"; title: string; blurb: string }[] = [
  { key: "staff", title: "Shared staff and management time", blurb: "A fixed % of each shared person's monthly cost (salary, NI, pension), charged by the company that employs them to the other. Management time is an agreed amount a month." },
  { key: "fixed", title: "Fixed amounts", blurb: "The same amount every month until it's changed." },
  { key: "marketing", title: "Marketing", blurb: "Ads are charged at what was actually spent for the brand in the Marketing section. The marketing person and tools are a fixed % split." },
  { key: "bills", title: "Bills split by %", blurb: "When a matching bill comes in (filed in the Hub, or from a Sage upload), the other company's share is added to that month." },
];

export type RuleInput = {
  kind: RuleKind; name: string; detail: string | null; from: Co;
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
  const from = (b.from ?? keep?.from ?? "PSG") as Co;
  if (!COS.includes(from)) return { error: "Say which company charges" };
  const amount = num(b.amount !== undefined ? b.amount : keep?.amount);
  if (amount === "bad" || (amount != null && amount < 0)) return { error: "The amount must be a number of pounds, 0 or more" };
  if (info.amount && amount == null) return { error: `Fill in the ${info.amount.toLowerCase()}` };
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
    kind, name, detail: str(b.detail !== undefined ? b.detail : keep?.detail, 200), from,
    amount: info.amount ? r2(amount!) : null, percent: info.percent ? r2(percent!) : null,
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
  }
}

/** What a rule comes to each month when it's a set amount (null = it depends on bills or spend). */
export function monthlyAmount(r: Pick<RuleInput, "kind" | "amount" | "percent">): number | null {
  if (r.kind === "staff" || r.kind === "mkt_team") return r2(((r.amount ?? 0) * (r.percent ?? 0)) / 100);
  if (r.kind === "mgmt" || r.kind === "fixed" || r.kind === "storage") return r2(r.amount ?? 0);
  return null;
}

const LABELS: Partial<Record<keyof RuleInput, string>> = {
  name: "name", detail: "details", from: "who charges", amount: "amount", percent: "share", supplierId: "supplier",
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
