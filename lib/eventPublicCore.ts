// Events stage 3.7 (19 Dec 2026, mock-up "Public info · Fieldguide later"): a public page per event with opening
// times, the site map, getting there and parking, FAQs and accessibility, and last-minute updates. Each part is a
// draft until published; only published parts show on the page. Pure rules, shared with the tests.

export type PartStatus = "draft" | "published";
export type Faq = { q: string; a: string };
export type Update = { id: string; at: string; text: string };
export type PublicInfo = {
  live: boolean; // the page itself is switched on
  opening: { text: string; status: PartStatus };
  map: { docId: number | null; status: PartStatus };
  travel: { text: string; status: PartStatus };
  faqs: { items: Faq[]; access: string; status: PartStatus };
  updates: Update[];
};
export const PART_KEYS = ["opening", "map", "travel", "faqs"] as const;
export type PartKey = (typeof PART_KEYS)[number];
export const PART_TITLE: Record<PartKey, string> = { opening: "Opening times", map: "Site map", travel: "Getting there and parking", faqs: "FAQs and accessibility" };
export const MAX_UPDATES = 30;

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : "");
const st = (v: unknown): PartStatus => (v === "published" ? "published" : "draft");

/** Whatever is saved, read safely. */
export function readInfo(raw: unknown): PublicInfo {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | unknown>;
  const part = (k: string) => (o[k] && typeof o[k] === "object" ? (o[k] as Record<string, unknown>) : {});
  const faqs = part("faqs");
  return {
    live: o.live === true,
    opening: { text: txt(part("opening").text, 600), status: st(part("opening").status) },
    map: { docId: Number.isInteger(part("map").docId) ? (part("map").docId as number) : null, status: st(part("map").status) },
    travel: { text: txt(part("travel").text, 3000), status: st(part("travel").status) },
    faqs: {
      items: (Array.isArray(faqs.items) ? faqs.items : []).slice(0, 40).map(f => ({ q: txt((f as Faq)?.q, 200), a: txt((f as Faq)?.a, 1500) })).filter(f => f.q && f.a),
      access: txt(faqs.access, 3000), status: st(faqs.status),
    },
    updates: (Array.isArray(o.updates) ? o.updates : []).slice(0, MAX_UPDATES).map(u => ({ id: txt((u as Update)?.id, 20), at: txt((u as Update)?.at, 40), text: txt((u as Update)?.text, 500) })).filter(u => u.id && u.text && !isNaN(Date.parse(u.at))),
  };
}

/** A change to one part: { part, text?, docId?, items?, access?, status? }. */
export function patchPart(info: PublicInfo, b: Record<string, unknown>, docIds: number[]): { error: string } | { info: PublicInfo } {
  const k = b.part as PartKey;
  if (!PART_KEYS.includes(k)) return { error: "Which part?" };
  const next = readInfo(JSON.parse(JSON.stringify(info)));
  const status = b.status === undefined ? next[k].status : b.status === "published" || b.status === "draft" ? b.status : null;
  if (!status) return { error: "Draft or published?" };
  if (k === "opening" || k === "travel") {
    const text = b.text === undefined ? next[k].text : txt(b.text, k === "opening" ? 600 : 3000);
    if (status === "published" && !text) return { error: `Write the ${PART_TITLE[k].toLowerCase()} before publishing` };
    next[k] = { text, status };
  } else if (k === "map") {
    const docId = b.docId === undefined ? next.map.docId : b.docId === null || b.docId === "" ? null : Number(b.docId);
    if (docId != null && !docIds.includes(docId)) return { error: "Pick a site plan from the event's documents (an image or PDF)" };
    if (status === "published" && docId == null) return { error: "Pick the site map before publishing" };
    next.map = { docId, status };
  } else {
    const items = b.items === undefined ? next.faqs.items : readInfo({ faqs: { items: b.items } }).faqs.items;
    const access = b.access === undefined ? next.faqs.access : txt(b.access, 3000);
    if (status === "published" && !items.length && !access) return { error: "Add a question or the accessibility notes before publishing" };
    next.faqs = { items, access, status };
  }
  return { info: next };
}

/** What the public see: published parts only, updates newest first. */
export function publicView(info: PublicInfo) {
  return {
    opening: info.opening.status === "published" ? info.opening.text : null,
    mapDocId: info.map.status === "published" ? info.map.docId : null,
    travel: info.travel.status === "published" ? info.travel.text : null,
    faqs: info.faqs.status === "published" ? info.faqs.items : [],
    access: info.faqs.status === "published" ? info.faqs.access || null : null,
    updates: [...info.updates].sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/** The card's rows, like the mock-up: "Opening times  Fri–Sun, 11:00–22:00", "Site map  v3 · published". */
export function cardRows(info: PublicInfo, mapName: string | null) {
  const chip = (s: PartStatus) => (s === "published" ? "Published" : "Draft");
  return [
    { key: "opening", title: PART_TITLE.opening, detail: info.opening.text.split("\n")[0] || "Not set", status: chip(info.opening.status) },
    { key: "map", title: PART_TITLE.map, detail: mapName ?? "Not picked", status: chip(info.map.status) },
    { key: "travel", title: PART_TITLE.travel, detail: info.travel.text ? `${info.travel.text.length > 60 ? `${info.travel.text.slice(0, 60)}…` : info.travel.text}` : "Not written", status: chip(info.travel.status) },
    { key: "faqs", title: PART_TITLE.faqs, detail: `${info.faqs.items.length} question${info.faqs.items.length === 1 ? "" : "s"}${info.faqs.access ? " · accessibility" : ""}`, status: chip(info.faqs.status) },
  ];
}
