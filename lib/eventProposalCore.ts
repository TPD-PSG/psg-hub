// Events stage 2.7 (19 Dec 2026, mock-up "Proposal builder"): a proposal's sections, pure rules (no database).
export const SECTION_KINDS = [
  { kind: "cover", title: "Cover" },
  { kind: "concept", title: "Concept and mood board" },
  { kind: "venue", title: "Venue options and layout" },
  { kind: "prices", title: "Price options" },
  { kind: "cases", title: "Case studies" },
  { kind: "team", title: "Team" },
  { kind: "timeline", title: "Timeline" },
  { kind: "terms", title: "Terms and accept" },
  { kind: "text", title: "Text" }, // an extra section of the team's own
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number]["kind"];
export const SECTION_STATUS = { draft: "Draft", check: "Check", done: "Done" } as const;
export type PriceOption = { name: string; price: number | null; items: string[]; recommended: boolean };
export type VenueOption = { name: string; capacity: string; layout: string; hold: string };
export type Section = {
  id: string; kind: SectionKind; title: string; status: keyof typeof SECTION_STATUS; body: string;
  images: number[]; venues: VenueOption[]; options: PriceOption[]; caseStudyIds: number[]; cvIds: number[];
  team: { name: string; role: string }[]; timeline: { label: string; when: string }[];
};

const s = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
const ids = (x: unknown, max: number) => (Array.isArray(x) ? [...new Set(x.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, max) : []);
const list = <T>(x: unknown, max: number, f: (o: Record<string, unknown>) => T | null): T[] =>
  (Array.isArray(x) ? x : []).slice(0, max).map(o => (o && typeof o === "object" ? f(o as Record<string, unknown>) : null)).filter((v): v is T => v != null);
const newId = () => Math.random().toString(36).slice(2, 10);

export function blankSection(kind: SectionKind, title?: string): Section {
  return { id: newId(), kind, title: title ?? SECTION_KINDS.find(k => k.kind === kind)!.title, status: "draft", body: "", images: [], venues: [], options: [], caseStudyIds: [], cvIds: [], team: [], timeline: [] };
}

/** Up to 20 sections, each kept to its kind's fields; the order given is the order shown. */
export function cleanSections(raw: unknown): { error: string } | { sections: Section[] } {
  if (!Array.isArray(raw)) return { error: "Sections are missing" };
  if (raw.length > 20) return { error: "Up to 20 sections" };
  const out: Section[] = [];
  for (const r of raw) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const kind = SECTION_KINDS.find(k => k.kind === o.kind)?.kind;
    if (!kind) return { error: "That section kind isn't one we have" };
    const id = typeof o.id === "string" && /^[a-z0-9]{4,16}$/.test(o.id) && !out.some(x => x.id === o.id) ? o.id : newId();
    out.push({
      id, kind, title: s(o.title, 120) || SECTION_KINDS.find(k => k.kind === kind)!.title,
      status: typeof o.status === "string" && o.status in SECTION_STATUS ? (o.status as Section["status"]) : "draft",
      body: s(o.body, 8000), images: ids(o.images, 12),
      venues: list(o.venues, 4, v => (s(v.name, 120) ? { name: s(v.name, 120), capacity: s(v.capacity, 60), layout: s(v.layout, 200), hold: s(v.hold, 60) } : null)),
      options: list(o.options, 4, v => {
        const p = v.price === "" || v.price == null ? null : Number(v.price);
        return s(v.name, 40) ? { name: s(v.name, 40), price: p != null && Number.isFinite(p) && p >= 0 && p < 1e8 ? Math.round(p * 100) / 100 : null, items: (Array.isArray(v.items) ? v.items : []).map(i => s(i, 160)).filter(Boolean).slice(0, 12), recommended: v.recommended === true } : null;
      }),
      caseStudyIds: ids(o.caseStudyIds, 6), cvIds: ids(o.cvIds, 8),
      team: list(o.team, 10, v => (s(v.name, 80) ? { name: s(v.name, 80), role: s(v.role, 80) } : null)),
      timeline: list(o.timeline, 12, v => (s(v.label, 80) ? { label: s(v.label, 80), when: s(v.when, 40) } : null)),
    });
  }
  return { sections: out };
}

/** The starting sections, as the mock-up lists them, with Good, Better, Best ready to price. */
export function starterSections(p: { venue: string | null; leadName: string | null }): Section[] {
  const prices = blankSection("prices");
  prices.options = [
    { name: "Good", price: null, items: ["Event management", "Stage, sound and lighting", "Run sheet and crew"], recommended: false },
    { name: "Better", price: null, items: ["Everything in Good"], recommended: true },
    { name: "Best", price: null, items: ["Everything in Better"], recommended: false },
  ];
  const venue = blankSection("venue");
  if (p.venue) venue.venues = [{ name: p.venue, capacity: "", layout: "", hold: "" }];
  const team = blankSection("team");
  if (p.leadName) team.team = [{ name: p.leadName, role: "Events lead" }, { name: "", role: "Production manager" }, { name: "", role: "Site manager" }].filter(t => t.name);
  const timeline = blankSection("timeline");
  timeline.timeline = [{ label: "Accept by", when: "" }, { label: "Venue confirmed", when: "" }, { label: "Final plans", when: "" }, { label: "Event", when: "" }];
  const terms = blankSection("terms");
  terms.body = "Prices exclude VAT. The event management fee is invoiced before the event, as set out in the PSG Event Terms and Conditions.";
  return [blankSection("cover"), blankSection("concept"), venue, prices, blankSection("cases"), team, timeline, terms];
}

/** The status chip on the sections list: "Done", "Check", "Draft", "3 from library", "From T&Cs". */
export function sectionChip(x: Section): string {
  if (x.kind === "cases" && x.status !== "done") return x.caseStudyIds.length ? `${x.caseStudyIds.length} from library` : "None picked";
  if (x.kind === "terms" && x.status === "draft") return "From T&Cs";
  return SECTION_STATUS[x.status];
}

/** What's not ready before it goes: price options without a price, nothing in the concept, no case study. */
export function proposalGaps(sections: Section[]): string[] {
  const gaps: string[] = [];
  const prices = sections.find(x => x.kind === "prices");
  if (!prices || !prices.options.length) gaps.push("Add the price options");
  else if (prices.options.some(o => o.price == null)) gaps.push("Price every option");
  const concept = sections.find(x => x.kind === "concept");
  if (concept && !concept.body.trim()) gaps.push("Write the concept");
  if (/\[[^\]]{2,80}\]/.test(sections.map(x => x.body).join("\n"))) gaps.push("Fill in the [placeholders]");
  if (sections.some(x => x.status !== "done" && x.kind !== "terms" && x.kind !== "cases")) gaps.push("Mark every section Done");
  return gaps;
}

/** Whether a section has anything to show the client (an empty one is left out of the preview and PDF). */
export function sectionHasContent(x: Section): boolean {
  if (x.kind === "cover" || x.kind === "terms") return true;
  return !!x.body.trim() || x.images.length > 0 || x.venues.length > 0 || x.options.length > 0 || x.caseStudyIds.length > 0 || x.cvIds.length > 0 || x.team.length > 0 || x.timeline.length > 0;
}
