// Tender feeds (4 Dec 2026, brought forward from stage 6 at Toby's request): reading notices from
// Find a Tender and Contracts Finder (both publish the Open Contracting Data Standard, OCDS) and
// deciding which match us. No imports, so tests can load it directly.

export type FeedSource = "find_a_tender" | "contracts_finder";
export type FeedSettings = { keywords: string[]; cpv: string[] };

/** The brief's starting list; editable on the pipeline (Feed settings). */
export const DEFAULT_FEED_SETTINGS: FeedSettings = {
  cpv: ["79952000", "79952100", "79950000"],
  keywords: ["festival", "conference", "AV", "staging", "lighting", "sound", "event production", "live events", "event management", "events"], // plain "production" matched rail and factory work (4 Dec)
};
export const CPV_LABEL: Record<string, string> = {
  "79952000": "Event services",
  "79952100": "Cultural event organisation",
  "79950000": "Exhibition, fair and congress organisation",
};

export type FeedNotice = {
  source: FeedSource; externalId: string; title: string; buyer: string | null; description: string | null;
  value: number | null; closesAt: Date | null; noticeUrl: string | null; cpv: string[]; publishedAt: Date | null;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const date = (v: unknown): Date | null => { const s = str(v); if (!s) return null; const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d; };

/** One OCDS release → a notice we can match (null if it isn't a tender notice we can use). */
export function noticeFrom(source: FeedSource, release: unknown): FeedNotice | null {
  const r = obj(release);
  const t = obj(r.tender);
  const ocid = str(r.ocid);
  const title = str(t.title);
  if (!ocid || !title) return null;
  const tags = arr(r.tag).map(String);
  if (tags.length && !tags.some(x => x === "tender" || x === "tenderUpdate" || x === "planning")) return null;
  const cpv = new Set<string>();
  const addClass = (c: unknown) => { const o = obj(c); const id = str(o.id); if (id && (!o.scheme || String(o.scheme).toUpperCase() === "CPV")) cpv.add(id.replace(/-\d$/, "")); };
  addClass(t.classification);
  for (const i of arr(t.items)) { addClass(obj(i).classification); arr(obj(i).additionalClassifications).forEach(addClass); }
  for (const l of arr(t.lots)) { addClass(obj(l).classification); arr(obj(obj(l).items)).forEach(addClass); }
  const buyerName = str(obj(r.buyer).name) ?? str(arr(r.parties).map(obj).find(p => arr(p.roles).includes("buyer"))?.name);
  const amount = obj(t.value).amount ?? obj(t.minValue).amount;
  const value = typeof amount === "number" && amount > 0 ? amount : typeof amount === "string" && Number(amount) > 0 ? Number(amount) : null;
  // A link people can open: the notice page where we know its shape, else the first document link
  const id = str(r.id);
  let noticeUrl: string | null = null;
  if (source === "find_a_tender" && id) noticeUrl = `https://www.find-tender.service.gov.uk/Notice/${encodeURIComponent(id.replace(/^ocds-[a-z0-9]+-/, "").split("_")[0])}`;
  if (source === "contracts_finder") { const guid = ocid.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0]; if (guid) noticeUrl = `https://www.contractsfinder.service.gov.uk/Notice/${guid}`; }
  if (!noticeUrl) noticeUrl = arr(t.documents).map(d => str(obj(d).url)).find(u => !!u && /^https:\/\//.test(u)) ?? null;
  return {
    source, externalId: ocid, title: title.slice(0, 300), buyer: buyerName?.slice(0, 200) ?? null,
    description: str(t.description)?.slice(0, 2000) ?? null, value, closesAt: date(obj(t.tenderPeriod).endDate),
    noticeUrl, cpv: [...cpv].slice(0, 20), publishedAt: date(r.date),
  };
}

/** Does a CPV code fall under one of ours? 79952000 covers 79952100 (trailing zeros = the family). */
export function cpvMatch(code: string, ours: string[]): string | null {
  for (const o of ours) {
    const stem = o.replace(/0+$/, "");
    if (stem.length >= 2 && code.startsWith(stem)) return o;
  }
  return null;
}

/** Why a notice matches, or null. Closed notices never match. */
export function matchReason(n: FeedNotice, s: FeedSettings, now = new Date()): string | null {
  if (n.closesAt && n.closesAt.getTime() <= now.getTime()) return null;
  for (const c of n.cpv) { const o = cpvMatch(c, s.cpv); if (o) return `CPV ${c}${CPV_LABEL[o] ? ` (${CPV_LABEL[o]})` : ""}`; }
  const hay = `${n.title} ${n.description ?? ""}`;
  for (const k of s.keywords) {
    const w = k.trim();
    if (!w) continue;
    // Whole words; short all-capitals words like "AV" only match in capitals (not "av" inside "have")
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|[^A-Za-z0-9])${esc}([^A-Za-z0-9]|$)`, w.length <= 3 && w === w.toUpperCase() ? "" : "i");
    if (re.test(hay)) return `keyword: ${w}`;
  }
  return null;
}

/** Clean settings from a form: CPV codes are 8 digits; keywords short and unique. */
export function cleanSettings(raw: unknown): FeedSettings | { error: string } {
  const o = obj(raw);
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/[,\n]/) : []).map(x => x.trim()).filter(Boolean);
  const cpv = [...new Set(list(o.cpv).map(c => c.replace(/-\d$/, "")))];
  if (cpv.some(c => !/^\d{8}$/.test(c))) return { error: "CPV codes are 8 digits, e.g. 79952000" };
  const keywords = [...new Set(list(o.keywords).map(k => k.slice(0, 40)))].slice(0, 60);
  if (!cpv.length && !keywords.length) return { error: "Keep at least one CPV code or keyword" };
  return { cpv: cpv.slice(0, 40), keywords };
}
