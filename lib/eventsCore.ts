// Events (build plan, 18 Dec 2026): the rules every part of Events shares. Browser-safe (no database), so the
// shell, the pages and the API all read the same types, sections and who-sees-what.
import { parsePerms } from "./permissions.ts";

// ── Event types ──────────────────────────────────────────────────────────────
// The plan's five kinds of work; private, charity and community share a filter on the list (mock-up 1)
export const EVENT_TYPES = [
  { key: "outdoor", label: "Outdoor festival", group: "outdoor" },
  { key: "conference", label: "Conference", group: "conference" },
  { key: "awards", label: "Awards dinner", group: "awards" },
  { key: "stand", label: "Exhibition stand", group: "stand" },
  { key: "private", label: "Private event", group: "private" },
  { key: "charity", label: "Charity event", group: "private" },
  { key: "community", label: "Community event", group: "private" },
] as const;
export type EventType = (typeof EVENT_TYPES)[number]["key"];
export const TYPE_GROUPS = [
  { key: "outdoor", label: "Outdoor and festivals" },
  { key: "conference", label: "Conferences and corporate" },
  { key: "awards", label: "Awards and dinners" },
  { key: "stand", label: "Exhibition stands" },
  { key: "private", label: "Private and charity" },
] as const;
export const isEventType = (v: unknown): v is EventType => EVENT_TYPES.some(t => t.key === v);
export const typeLabel = (k: string | null | undefined) => EVENT_TYPES.find(t => t.key === k)?.label ?? "Event";
export const typeGroup = (k: string | null | undefined) => EVENT_TYPES.find(t => t.key === k)?.group ?? "outdoor";
/** "Outdoor · [Park]" on the list: the short word for the type */
export const typeShort = (k: string | null | undefined) => ({ outdoor: "Outdoor", conference: "Conference", awards: "Awards", stand: "Exhibition stand", private: "Private", charity: "Charity", community: "Community" } as Record<string, string>)[k ?? ""] ?? "Event";

// ── Statuses ─────────────────────────────────────────────────────────────────
export const EVENT_STATUSES = [
  { key: "pencilled", label: "Pencilled" },
  { key: "confirmed", label: "Confirmed" },
  { key: "live", label: "Live" },
  { key: "wrap", label: "Wrap-up" },
  { key: "closed", label: "Closed" },
  { key: "cancelled", label: "Cancelled" },
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number]["key"];
export const isEventStatus = (v: unknown): v is EventStatus => EVENT_STATUSES.some(s => s.key === v);
export const statusLabel = (k: string | null | undefined) => EVENT_STATUSES.find(s => s.key === k)?.label ?? "Pencilled";
/** Statuses that count as won work (revenue, "events confirmed") */
export const WON_STATUSES: readonly string[] = ["confirmed", "live", "wrap", "closed"];

// ── Client types (plan, phase 1) ─────────────────────────────────────────────
export const CLIENT_TYPES = [
  { key: "business", label: "Business" },
  { key: "private", label: "Private individual" },
  { key: "charity", label: "Charity" },
  { key: "community", label: "Community group or council" },
  { key: "venue_planner", label: "Booked through a venue or planner" },
] as const;
export const isClientType = (v: unknown) => CLIENT_TYPES.some(t => t.key === v);
export const clientTypeLabel = (k: string | null | undefined) => CLIENT_TYPES.find(t => t.key === k)?.label ?? null;

// ── Sections (the event's left panel, mock-ups) ──────────────────────────────
// `prod` is the Productions section an event section reuses (same tab, same API, same hidden-section key).
export type EventSection = { key: string; label: string; prod?: string };
export const EVENT_GROUPS: { label: string; sections: EventSection[] }[] = [
  { label: "Plan", sections: [
    { key: "overview", label: "Overview" }, { key: "checklist", label: "Checklist" }, { key: "dates", label: "Dates and sites" },
    { key: "schedule", label: "Schedule", prod: "schedule" }, { key: "advancing", label: "Advancing", prod: "advancing" },
    { key: "rider", label: "Rider", prod: "rider" }, { key: "onday", label: "Run sheets and on the day" },
  ] },
  { label: "People", sections: [
    { key: "crew", label: "Crew", prod: "crew" }, { key: "contacts", label: "Contacts", prod: "contacts" },
    { key: "accommodation", label: "Accommodation", prod: "accommodation" }, { key: "guests", label: "Guests" },
  ] },
  { label: "Money", sections: [
    { key: "budget", label: "Budget", prod: "budget" }, { key: "funds", label: "Client funds" },
    { key: "contract", label: "Contract and insurance" }, { key: "income", label: "Income" },
  ] },
  { label: "Logistics", sections: [{ key: "suppliers", label: "Suppliers and kit" }, { key: "haulage", label: "Haulage", prod: "haulage" }] },
  { label: "Safety", sections: [{ key: "safety", label: "Safety and licensing", prod: "hs" }] },
  { label: "Apps", sections: [{ key: "apps", label: "PSG apps" }] },
  { label: "Records", sections: [
    { key: "documents", label: "Documents", prod: "documents" }, { key: "links", label: "Links", prod: "links" },
    { key: "wrap", label: "Wrap-up" }, { key: "clientview", label: "Client view" },
  ] },
];
export const ALL_SECTIONS = EVENT_GROUPS.flatMap(g => g.sections);
export const sectionByKey = (k: string) => ALL_SECTIONS.find(s => s.key === k);

// Sections built so far: the rest stay out of the menu until their stage is done (stage 1.1, 19 Dec 2026)
export const BUILT_SECTIONS = new Set(["overview", "checklist", "dates", "funds", "clientview", "income", "wrap", "suppliers", "safety", "contract", "onday", "schedule", "advancing", "rider", "crew", "contacts", "accommodation", "budget", "haulage", "documents", "links"]);

// Sections that depend on the event type (mock-up 23). Every other section is on for every type.
// Defaults per type; any event can switch a section on or off (EventRecord.sections).
export const TYPE_SECTION_DEFAULTS: Record<string, Partial<Record<EventType, boolean>>> = {
  guests: { outdoor: false, conference: true, awards: true, stand: false, private: true, charity: true, community: false },
  funds: { outdoor: true, conference: true, awards: true, stand: false, private: false, charity: true, community: false },
  income: { outdoor: true, conference: true, awards: false, stand: false, private: false, charity: true, community: true },
  dates: { outdoor: true, conference: false, awards: false, stand: true, private: false, charity: false, community: false },
};

/** What Events › Set up has changed from the defaults (stage 1.5): sections per type, and who sees what. */
export type EventsRules = {
  typeSections?: Record<string, Partial<Record<string, boolean>>>;
  roleSections?: Partial<Record<string, string[]>>;
};

/** Is this section switched on for an event of this type, with its own changes (and Set up's)? */
export function sectionOn(key: string, type: string, overrides: Record<string, boolean> | null | undefined, rules?: EventsRules | null): boolean {
  if (overrides && typeof overrides[key] === "boolean") return overrides[key];
  const set = rules?.typeSections?.[key]?.[type];
  if (typeof set === "boolean") return set;
  const d = TYPE_SECTION_DEFAULTS[key];
  if (!d) return true;
  return d[type as EventType] ?? true;
}

// ── Roles and who sees what ──────────────────────────────────────────────────
// Admin › Users gives each person with Events an events role. Admins count as directors; a PSG staff login
// with the Finance tick counts as Finance (Toby, 19 Dec 2026). Freelancers are always crew.
export const EVENTS_ROLES = [
  { key: "lead", label: "Events lead" },
  { key: "pm", label: "Production manager" },
  { key: "finance", label: "Finance" },
  { key: "director", label: "Director" },
  { key: "crew", label: "Crew" },
] as const;
export type EventsRole = (typeof EVENTS_ROLES)[number]["key"];
export const isEventsRole = (v: unknown): v is EventsRole => EVENTS_ROLES.some(r => r.key === v);
export const eventsRoleLabel = (k: string | null | undefined) => EVENTS_ROLES.find(r => r.key === k)?.label ?? "";

/** This login's events role, or null if Events isn't theirs. */
export function eventsRoleOf(role: string | null | undefined, rawPerms: string | null | undefined): EventsRole | null {
  if (role === "admin") return "director";
  if (role !== "member" && role !== "freelancer") return null;
  if (!rawPerms) return null; // nothing saved: the everyday sections, which never included Events
  const p = parsePerms(rawPerms);
  const stored = (p as { eventsRole?: unknown }).eventsRole;
  if (role === "freelancer") return p.modules.includes("events") ? "crew" : null;
  if (p.modules.includes("events")) return isEventsRole(stored) ? stored : "lead";
  // The Finance tick counts as Finance for Events too (Toby, 19 Dec 2026)
  if (p.modules.includes("finance")) return "finance";
  return null;
}
export const canUseEvents = (role: string | null | undefined, rawPerms: string | null | undefined) => eventsRoleOf(role, rawPerms) !== null;
/** Directors and Finance see every event; everyone else only the events whose team they're on. */
export const seesAllEvents = (r: EventsRole | null) => r === "director" || r === "finance";

// Who sees which sections inside an event (mock-up 23, "Who sees what"). Set up › Access will let these
// change; until then these are the rules.
const ALL_KEYS = ALL_SECTIONS.map(s => s.key);
export const ROLE_SECTIONS: Record<EventsRole, string[]> = {
  lead: ALL_KEYS,
  director: ALL_KEYS,
  // PMs see the budget, not client funds or the contract
  pm: ALL_KEYS.filter(k => k !== "funds" && k !== "contract"),
  // Finance: everything but the run sheets
  finance: ALL_KEYS.filter(k => k !== "onday"),
  // Crew: run sheets and site contacts, on the day
  crew: ["onday"],
};
/** Does this role see this section? Directors always see everything; the rest as Set up says, else the defaults. */
export function roleSees(r: EventsRole | null, key: string, rules?: EventsRules | null): boolean {
  if (!r) return false;
  if (r === "director") return true;
  const set = rules?.roleSections?.[r];
  return (Array.isArray(set) ? set : ROLE_SECTIONS[r]).includes(key);
}

/** The sections this person sees on this event, in panel order: built, on for the type, allowed for the role. */
export function visibleGroups(r: EventsRole | null, type: string, overrides: Record<string, boolean> | null | undefined, rules?: EventsRules | null) {
  return EVENT_GROUPS
    .map(g => ({ label: g.label, sections: g.sections.filter(s => BUILT_SECTIONS.has(s.key) && sectionOn(s.key, type, overrides, rules) && roleSees(r, s.key, rules)) }))
    .filter(g => g.sections.length);
}

/** Productions section keys this role may not use on an event's production (enforced by lib/access). */
export function hiddenProdSections(r: EventsRole | null, rules?: EventsRules | null): string[] {
  return ALL_SECTIONS.filter(s => s.prod && !roleSees(r, s.key, rules)).map(s => s.prod as string)
    // Productions-only sections an event never shows: off for anyone reaching it as an event
    .concat(r === "crew" ? ["callsheets", "tour", "reports", "closedown", "notes", "meetings", "tasks"] : []);
}

/** The request header the door (proxy) sets on an Events-only visit to a production API (lib/access). */
export const EVENTS_DOOR = "x-hub-events-door";

/** Tidy Set up's sections-per-type and who-sees-what before saving: known sections, types and roles only. */
export function cleanRules(raw: unknown): EventsRules {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: EventsRules = {};
  if (o.typeSections && typeof o.typeSections === "object") {
    out.typeSections = {};
    for (const [k, v] of Object.entries(o.typeSections as Record<string, unknown>)) {
      if (k === "overview" || !ALL_KEYS.includes(k) || !v || typeof v !== "object") continue;
      const row: Partial<Record<string, boolean>> = {};
      for (const [t, on] of Object.entries(v as Record<string, unknown>)) if (isEventType(t) && typeof on === "boolean") row[t] = on;
      out.typeSections[k] = row;
    }
  }
  if (o.roleSections && typeof o.roleSections === "object") {
    out.roleSections = {};
    for (const [r, v] of Object.entries(o.roleSections as Record<string, unknown>)) {
      if (!isEventsRole(r) || r === "director" || !Array.isArray(v)) continue;
      out.roleSections[r] = [...new Set(v.filter((k): k is string => typeof k === "string" && ALL_KEYS.includes(k)))];
    }
  }
  return out;
}

// ── Suppliers (stage 2.1, mock-ups "Suppliers and kit" and "Supplier directory") ──────────────
export const SUPPLIER_STATUSES = [
  { key: "preferred", label: "Preferred", tone: "good" },
  { key: "approved", label: "Approved", tone: null },
  { key: "review", label: "Review", tone: "warn" },
  { key: "blocked", label: "Don't use", tone: "bad" },
] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number]["key"];
export const isSupplierStatus = (v: unknown): v is SupplierStatus => SUPPLIER_STATUSES.some(s => s.key === v);
export const CERT_KINDS = ["Public liability", "Structural calcs", "Wind rating", "Electrical certificate", "Gas safety", "SIA licences", "Food hygiene", "Fire certificate", "Risk assessment and method statement"];

type Tone = "good" | "warn" | "bad" | null;
const MONTH = (d: Date) => d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

/** A supplier's certificates in one line: missing, expired, expiring within 60 days, or all in date. */
export function certSummary(
  certs: { kind: string; receivedAt: Date | string | null; expiresAt: Date | string | null }[],
  insurance: { expiresAt: Date | string | null } | null,
  today: Date | string,
): { label: string; tone: Tone } {
  const t = dayOf(today), soon = t + 60 * DAY;
  const all = [...(insurance ? [{ kind: "PLI", receivedAt: insurance.expiresAt, expiresAt: insurance.expiresAt }] : []), ...certs];
  if (!all.length) return { label: "None on file", tone: "warn" };
  const short = (k: string) => (k === "Public liability" ? "PLI" : k);
  const missing = all.filter(c => !c.receivedAt);
  if (missing.length) return { label: missing.length === 1 ? `${short(missing[0].kind)} missing` : `${missing.length} missing`, tone: "bad" };
  const expired = all.filter(c => c.expiresAt && dayOf(c.expiresAt) < t);
  if (expired.length) return { label: expired.length === 1 ? `${short(expired[0].kind)} expired` : `${expired.length} expired`, tone: "bad" };
  const expiring = all.filter(c => c.expiresAt && dayOf(c.expiresAt) <= soon).sort((a, b) => dayOf(a.expiresAt!) - dayOf(b.expiresAt!));
  if (expiring.length) return { label: `${short(expiring[0].kind)} expires ${MONTH(new Date(expiring[0].expiresAt!))}`, tone: "warn" };
  return { label: "All in date", tone: "good" };
}

/** A booking's status as the mock-up shows it: Booked, Quote in, To book, Cancelled. */
export function bookingStatus(b: { status: string; purchaseOrderId: number | null; quotes: number }): { label: string; tone: Tone } {
  if (b.status === "cancelled") return { label: "Cancelled", tone: null };
  if (b.status === "booked" || b.purchaseOrderId) return { label: "Booked", tone: "good" };
  if (b.quotes > 0) return { label: b.quotes === 1 ? "Quote in" : `${b.quotes} quotes in`, tone: "warn" };
  return { label: "To book", tone: null };
}

// ── Countdown checklist (stage 1.5, mock-up "Checklist") ──────────────────────
export type ChecklistTemplateItem = { weeks: number; title: string; who: string | null };

/** A template's items, tidied: whole weeks 0–104, a title, sorted furthest out first. */
export function cleanTemplateItems(raw: unknown): ChecklistTemplateItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(r => (r && typeof r === "object" ? (r as Record<string, unknown>) : {}))
    .map(r => ({ weeks: Math.round(Number(r.weeks)), title: typeof r.title === "string" ? r.title.trim().slice(0, 200) : "", who: typeof r.who === "string" && r.who.trim() ? r.who.trim().slice(0, 80) : null }))
    .filter(r => r.title && Number.isFinite(r.weeks) && r.weeks >= 0 && r.weeks <= 104)
    .slice(0, 100)
    .sort((a, b) => b.weeks - a.weeks);
}

const DAY = 86400e3;
const dayOf = (d: Date | string) => { const x = new Date(d); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); };

/** When an item is due: its own date if set, otherwise N weeks before the build. */
export function checklistDue(build: Date | string | null | undefined, weeks: number, own?: Date | string | null): Date | null {
  if (own) return new Date(dayOf(own));
  if (!build) return null;
  return new Date(dayOf(build) - weeks * 7 * DAY);
}

/** "26 weeks", "1 week", "Build week". */
export const checklistWhen = (weeks: number) => (weeks <= 0 ? "Build week" : weeks === 1 ? "1 week" : `${weeks} weeks`);

/** Done, N days late, due in N days (within a week), or to do. */
export function checklistStatus(due: Date | string | null, doneAt: Date | string | null, today: Date | string): { label: string; tone: "good" | "bad" | "warn" | null } {
  if (doneAt) return { label: "Done", tone: "good" };
  if (!due) return { label: "To do", tone: null };
  const days = Math.round((dayOf(due) - dayOf(today)) / DAY);
  if (days < 0) return { label: `${-days} day${days === -1 ? "" : "s"} late`, tone: "bad" };
  if (days === 0) return { label: "Due today", tone: "warn" };
  if (days <= 7) return { label: `Due in ${days} day${days === 1 ? "" : "s"}`, tone: "warn" };
  return { label: "To do", tone: null };
}

/** Who an item's "who" points at on this event: the events lead, or the person booked in that team role. */
export function checklistOwner(who: string | null, lead: string | null, team: { role: string; name?: string | null }[]): string | null {
  if (!who) return null;
  if (/^events lead$/i.test(who)) return lead;
  const row = team.find(t => t.role.toLowerCase() === who.toLowerCase() && t.name);
  return row?.name ?? null;
}

// ── Numbers ──────────────────────────────────────────────────────────────────
/** EV-27-001: the year of the event's build (or now), then a running number for that year. */
export function eventNumber(year: number, n: number) {
  return `EV-${String(year % 100).padStart(2, "0")}-${String(n).padStart(3, "0")}`;
}

/** "build 7 Jun, live 11–13 Jun 2027, de-rig to 15 Jun" (mock-up header) */
export function datesLine(build: string | Date | null | undefined, liveStart: string | Date | null | undefined, liveEnd: string | Date | null | undefined, derig: string | Date | null | undefined): string {
  const d = (v: string | Date | null | undefined) => (v ? new Date(v) : null);
  const b = d(build), ls = d(liveStart), le = d(liveEnd), dr = d(derig);
  const dm = (x: Date) => x.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
  const parts: string[] = [];
  if (b) parts.push(`build ${dm(b)}`);
  if (ls) {
    const yr = (le ?? ls).toLocaleDateString("en-GB", { year: "numeric", timeZone: "Europe/London" });
    const sameMonth = le && le.getUTCMonth() === ls.getUTCMonth();
    const live = !le || le.toDateString() === ls.toDateString() ? `${dm(ls)} ${yr}`
      : sameMonth ? `${ls.toLocaleDateString("en-GB", { day: "numeric", timeZone: "Europe/London" })}–${dm(le)} ${yr}` : `${dm(ls)} – ${dm(le)} ${yr}`;
    parts.push(`live ${live}`);
  }
  if (dr) parts.push(`de-rig to ${dm(dr)}`);
  return parts.join(", ");
}

/** "11–13 Jun" on the list */
export function shortDates(liveStart: string | Date | null | undefined, liveEnd: string | Date | null | undefined, build?: string | Date | null): string {
  const s = liveStart ? new Date(liveStart) : build ? new Date(build) : null;
  if (!s) return "Dates to set";
  const e = liveEnd ? new Date(liveEnd) : null;
  const dm = (x: Date) => x.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
  if (!e || e.toDateString() === s.toDateString()) return s.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
  if (e.getUTCMonth() === s.getUTCMonth()) return `${s.toLocaleDateString("en-GB", { day: "numeric", timeZone: "Europe/London" })}–${dm(e)}`;
  return `${dm(s)} – ${dm(e)}`;
}

// ── The Overview's Team box (stage 1.2) ──
export const TEAM_STATUSES = { set: "Set", offer: "Offer out", tbc: "TBC" } as const;
export type TeamStatus = keyof typeof TEAM_STATUSES;
/** A row of the Team box: a named person (a Hub login or just a name), or a number of crew still to book. */
export type TeamRole = { role: string; userId?: number | null; name?: string | null; status: TeamStatus; needed?: number | null; booked?: number | null };
/** The rows a new event starts with (mock-up): events lead, site manager, PM, crew, safety advisor. */
export const DEFAULT_TEAM_ROLES: TeamRole[] = [
  { role: "Site manager", status: "tbc" },
  { role: "Production manager", status: "tbc" },
  { role: "Crew (build)", status: "tbc", needed: null, booked: null },
  { role: "Safety advisor", status: "tbc" },
];

/** Tidy what the browser sent for the Team box; an error sentence if it isn't a list of rows. */
export function cleanTeamRoles(raw: unknown): { data: TeamRole[] } | { error: string } {
  if (raw == null) return { data: [] };
  if (!Array.isArray(raw) || raw.length > 30) return { error: "The team list isn't right" };
  const out: TeamRole[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") return { error: "The team list isn't right" };
    const o = r as Record<string, unknown>;
    const role = typeof o.role === "string" ? o.role.trim().slice(0, 60) : "";
    if (!role) return { error: "Each team row needs a role, such as Site manager" };
    const status = typeof o.status === "string" && o.status in TEAM_STATUSES ? (o.status as TeamStatus) : "tbc";
    const n = (v: unknown) => (v === "" || v == null ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < 10000 ? Number(v) : undefined);
    const needed = n(o.needed), booked = n(o.booked), userId = n(o.userId);
    if (needed === undefined || booked === undefined || userId === undefined) return { error: `The numbers for ${role} must be whole numbers` };
    const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 100) : null;
    // A crew-numbers row keeps "needed" even while it is blank, so it stays a numbers row
    const counts = "needed" in o || "booked" in o;
    out.push({ role, status, ...(userId ? { userId } : {}), ...(name && !counts ? { name } : {}), ...(counts ? { needed, booked } : {}) });
  }
  return { data: out };
}

/** The Team box's status words for a row: "12 of 16 · 4 to book" for crew counts, else Set / Offer out / TBC. */
export function teamRowStatus(r: TeamRole): { who: string; status: string; tone: "good" | "warn" | "muted" } {
  if (r.needed !== undefined) {
    if (r.needed == null) return { who: r.booked != null ? `${r.booked} booked` : "–", status: "Numbers to set", tone: "muted" };
    const b = r.booked ?? 0, left = Math.max(0, r.needed - b);
    return { who: `${b} of ${r.needed}`, status: left ? `${left} to book` : "All booked", tone: left ? "warn" : "good" };
  }
  return { who: r.name ?? "–", status: TEAM_STATUSES[r.status], tone: r.status === "set" ? "good" : r.status === "offer" ? "warn" : "muted" };
}

/** The week strip on the Overview: each day from build to de-rig, as Build, Live or De-rig (at most 21 days). */
export function eventDays(build: string | Date | null | undefined, liveStart: string | Date | null | undefined, liveEnd: string | Date | null | undefined, derig: string | Date | null | undefined) {
  const iso = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : null);
  const ls = iso(liveStart), le = iso(liveEnd) ?? ls;
  const from = iso(build) ?? ls, to = iso(derig) ?? le;
  if (!from || !to || to < from) return [];
  const out: { day: string; phase: "Build" | "Live" | "De-rig" | "Event" }[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); out.length < 21; t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (day > to) break;
    out.push({ day, phase: !ls ? "Event" : day < ls ? "Build" : le && day > le ? "De-rig" : "Live" });
  }
  return out;
}

// ── Event management fee (stage 1.3) ──
// Set per deal (mock-up): a set fee over agreed payments, or a weekly fee invoiced every few weeks, in advance
// or for the weeks worked. Either way the payments are FeeStage rows of kind "event", which Finance invoices
// from Finance › Production Management next to PM fees (Toby, 19 Dec), coded 4002 Event management.
export const EVENT_FEE_NOMINAL = "4002";
export const FEE_TYPES = { set: "Set fee", weekly: "Weekly fee" } as const;
export type FeeType = keyof typeof FEE_TYPES;
export type FeePayment = { label: string; amount: number; dueDate: string | null };

const isoDay = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : null);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dm = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A set fee's starting payments: half on booking, half before the build (whole pounds, rounding on the last). */
export function splitEventFee(total: number, today: string, build: string | Date | null | undefined): FeePayment[] {
  const first = Math.round(total / 2);
  return [
    { label: "On booking", amount: first, dueDate: today },
    { label: "Before build", amount: Math.round(total) - first, dueDate: isoDay(build) ? addDays(isoDay(build)!, -14) : null },
  ];
}

/**
 * A weekly fee's invoices: every `every` weeks from `from` to `to`, each for the weeks in it (a part week counts
 * as a week), due at the start of its weeks when invoiced in advance, else at the end. At most 52.
 */
export function weeklyFeePayments(weekly: number, every: number, inAdvance: boolean, from: string | Date | null | undefined, to: string | Date | null | undefined): FeePayment[] {
  const f = isoDay(from), t = isoDay(to);
  if (!f || !t || t < f || !(weekly > 0) || !(every >= 1)) return [];
  const out: FeePayment[] = [];
  let n = 1;
  for (let start = f; start <= t && out.length < 52; start = addDays(start, every * 7)) {
    const endFull = addDays(start, every * 7 - 1), end = endFull < t ? endFull : t;
    const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
    const weeks = Math.ceil(days / 7);
    out.push({ label: `${weeks === 1 ? `Week ${n}` : `Weeks ${n}–${n + weeks - 1}`} (${dm(start)} – ${dm(end)})`, amount: Math.round(weekly * weeks * 100) / 100, dueDate: inAdvance ? start : end });
    n += weeks;
  }
  return out;
}

// ── Stage 2.2 (19 Dec 2026, mock-up "Suppliers and kit"): power plan, accreditation, supplier schedule ──
export type PowerPlan = { generators: string; fuel: string; refuel: string; distribution: string; notes: string };
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** The power plan from a request body or the stored JSON: short text fields, all optional. */
export function cleanPower(raw: unknown): PowerPlan {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { generators: txt(b.generators, 200), fuel: txt(b.fuel, 200), refuel: txt(b.refuel, 100), distribution: txt(b.distribution, 300), notes: txt(b.notes, 1000) };
}
export const PASS_GROUPS = ["Crew", "Artists", "Suppliers", "Guests", "Volunteers", "Traders", "Press"] as const;
export const PASS_ISSUERS = { wristbands: "Wristbands", paper: "Printed passes", laminate: "The Laminate (when ready)" } as const;
export type Passes = { groups: { group: string; count: number | null; access: string }[]; issuedWith: keyof typeof PASS_ISSUERS };
/** Accreditation: up to 20 groups with a count and where they can go; who issues them. Empty groups drop out. */
export function cleanPasses(raw: unknown): Passes {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const groups = (Array.isArray(b.groups) ? b.groups : []).slice(0, 20).map(g => {
    const o = g && typeof g === "object" ? (g as Record<string, unknown>) : {};
    const n = o.count === "" || o.count == null ? null : Math.round(Number(o.count));
    return { group: txt(o.group, 60), count: n != null && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null, access: txt(o.access, 200) };
  }).filter(g => g.group);
  const iw = typeof b.issuedWith === "string" && b.issuedWith in PASS_ISSUERS ? (b.issuedWith as Passes["issuedWith"]) : "wristbands";
  return { groups, issuedWith: iw };
}
export const passTotal = (p: Passes) => p.groups.reduce((s, g) => s + (g.count ?? 0), 0);

export type ScheduleRow = { at: string; kind: "arrive" | "leave" | "haulage"; what: string; who: string };
/** The supplier schedule: every booking's arrival and departure and every haulage movement, in time order (cancelled left out). */
export function supplierSchedule(bookings: { what: string; supplier: string | null; arriveAt: Date | string | null; leaveAt: Date | string | null; cancelled?: boolean }[], moves: { departureAt: Date | string; cargo: string | null; company: string }[]): ScheduleRow[] {
  const iso = (d: Date | string) => new Date(d).toISOString();
  const rows: ScheduleRow[] = [];
  for (const b of bookings) {
    if (b.cancelled) continue;
    if (b.arriveAt) rows.push({ at: iso(b.arriveAt), kind: "arrive", what: b.what, who: b.supplier ?? "No supplier yet" });
    if (b.leaveAt) rows.push({ at: iso(b.leaveAt), kind: "leave", what: b.what, who: b.supplier ?? "No supplier yet" });
  }
  for (const m of moves) rows.push({ at: iso(m.departureAt), kind: "haulage", what: m.cargo || "Haulage", who: m.company });
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

/** Crew from a crew booking's plan: the most people any role needs on one day, summed over roles. */
export function planHeadcount(content: { roles: { id: string }[]; days: { id: string }[]; cells: Record<string, { count: number }> }): number {
  return content.roles.reduce((s, r) => s + Math.max(0, ...content.days.map(d => content.cells[`${r.id}:${d.id}`]?.count ?? 0)), 0);
}
export const PICK_BOOKED = new Set(["confirmed", "sheet_sent", "times_confirmed"]);

// ── Stage 2.3 (19 Dec 2026, mock-up "Safety and licensing"): the EMP, numbers per day, licences ──
export const EMP_STATUS = { to_write: "To write", draft: "Draft", done: "Done", na: "Not needed" } as const;
export type EmpStatus = keyof typeof EMP_STATUS;
export type EmpItem = { key: string; title: string; status: EmpStatus; note: string };
/** The EMP's parts from the template: the same for every type, with traffic and road closures for events outdoors. */
export function empTemplate(type: string): EmpItem[] {
  const parts: [string, string][] = [
    ["overview", "Event overview and contacts"], ["ras", "Risk assessments (group 1–25 scale)"], ["methods", "Method statements: build, de-rig"],
    ["fire", "Fire plan"], ["crowd", "Crowd management plan"], ["welfare", "Accessibility and welfare"], ["weather", "Weather plan and wind limits"],
    ["numbers", "Medical, security, stewarding"],
  ];
  if (["outdoor", "community", "charity"].includes(type)) parts.push(["traffic", "Traffic and road closures"]);
  return parts.map(([key, title]) => ({ key, title, status: "to_write", note: "" }));
}
/** The stored EMP, or the template's when there isn't one. Unknown statuses read as To write; up to 30 parts. */
export function cleanEmp(raw: unknown, type: string): EmpItem[] {
  if (!Array.isArray(raw) || !raw.length) return empTemplate(type);
  const seen = new Set<string>();
  return raw.slice(0, 30).map((x, i) => {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const title = txt(o.title, 120);
    let key = txt(o.key, 40) || `part${i}`;
    if (seen.has(key)) key = `${key}${i}`;
    seen.add(key);
    const status = typeof o.status === "string" && o.status in EMP_STATUS ? (o.status as EmpStatus) : "to_write";
    return { key, title, status, note: txt(o.note, 300) };
  }).filter(p => p.title);
}
export type EmpAuto = { ras: { count: number; signed: boolean }; methods: number; wind: { mph: number; supplier: string } | null; numbersSet: boolean };
/** What each EMP part shows: the risk assessments and method statements come from the H&S pack, the weather plan from supplier wind limits. */
export function empLabel(p: EmpItem, a: EmpAuto): { label: string; tone: "good" | "warn" | "bad" | null; auto: boolean } {
  if (p.key === "ras" && a.ras.count) return { label: `${a.ras.count} RA${a.ras.count === 1 ? "" : "s"}${a.ras.signed ? " · countersigned" : ""}`, tone: a.ras.signed ? "good" : "warn", auto: true };
  if (p.key === "methods" && a.methods) return { label: `${a.methods} written`, tone: "warn", auto: true };
  if (p.key === "weather" && a.wind && p.status !== "done") return { label: `Lowest wind limit ${a.wind.mph} mph (${a.wind.supplier})`, tone: "warn", auto: true };
  if (p.key === "numbers" && a.numbersSet && p.status !== "done") return { label: "Numbers set", tone: "good", auto: true };
  const tone = p.status === "done" ? "good" : p.status === "draft" ? "warn" : p.status === "na" ? null : "bad";
  return { label: EMP_STATUS[p.status], tone, auto: false };
}

export type SafetyNumbers = { capacity: number | null; medical: number | null; security: number | null; stewards: number | null; notes: string };
const whole = (v: unknown) => { if (v === "" || v == null) return null; const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 1000000 ? n : null; };
export function cleanNumbers(raw: unknown): SafetyNumbers {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { capacity: whole(b.capacity), medical: whole(b.medical), security: whole(b.security), stewards: whole(b.stewards), notes: txt(b.notes, 1000) };
}
export const numbersSet = (n: SafetyNumbers) => n.medical != null || n.security != null || n.stewards != null;

export const LICENCE_STATUS = {
  to_apply: { label: "To apply", tone: "bad" }, draft: { label: "Draft", tone: "warn" }, applied: { label: "With council", tone: "warn" },
  booked: { label: "Booked", tone: "good" }, granted: { label: "Granted", tone: "good" }, refused: { label: "Refused", tone: "bad" }, done: { label: "Done", tone: "good" },
} as const;
export type LicenceStatus = keyof typeof LICENCE_STATUS;
export const LICENCE_DATE_KINDS = { by: "Due by", on: "On", applied: "Applied" } as const;
export const LICENCE_SUGGESTIONS = ["Premises licence", "Temporary event notice (TEN)", "Venue licence check", "Road closure order", "SAG meeting", "Noise management plan", "Street trading consent", "Alcohol licence (DPS named)"];
/** How a licence's date reads: "applied 20 Nov", "by 1 Mar", "Tue 9 Feb". */
export function licenceWhen(kind: string, date: Date | string | null): string {
  if (!date) return kind === "on" ? "Date to set" : "–";
  const d = new Date(date);
  if (kind === "on") return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
  const dm = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
  return kind === "applied" ? `applied ${dm}` : `by ${dm}`;
}
/** A licence from a request body: what it is (needed when creating), when, its status and reference. */
export function readLicence(b: Record<string, unknown>, creating: boolean): { error: string } | { what?: string; dateKind?: string; date?: Date | null; status?: LicenceStatus; reference?: string | null; notes?: string | null } {
  const out: { what?: string; dateKind?: string; date?: Date | null; status?: LicenceStatus; reference?: string | null; notes?: string | null } = {};
  if (creating || b.what !== undefined) { const w = txt(b.what, 120); if (!w) return { error: "Say what the licence or date is" }; out.what = w; }
  if (b.dateKind !== undefined) { if (typeof b.dateKind !== "string" || !(b.dateKind in LICENCE_DATE_KINDS)) return { error: "Unknown date kind" }; out.dateKind = b.dateKind; }
  if (b.date !== undefined) { if (b.date === null || b.date === "") out.date = null; else { const d = new Date(String(b.date)); if (isNaN(d.getTime())) return { error: "That date isn't valid" }; out.date = d; } }
  if (b.status !== undefined) { if (typeof b.status !== "string" || !(b.status in LICENCE_STATUS)) return { error: "Unknown status" }; out.status = b.status as LicenceStatus; }
  if (b.reference !== undefined) out.reference = txt(b.reference, 120) || null;
  if (b.notes !== undefined) out.notes = txt(b.notes, 1000) || null;
  return out;
}

// ── Stage 2.5 (19 Dec 2026, mock-up "Contract and insurance") ──
export type CancelBand = { fromWeeks: number; pct: number };
/** Cancellation charges: up to 8 bands, whole weeks 0–104 and 0–100 % of the fee, furthest out first; one band must start at 0 weeks. */
export function cleanCancellation(raw: unknown): { error: string } | { bands: CancelBand[] } {
  if (!Array.isArray(raw) || !raw.length) return { error: "Give at least one cancellation charge" };
  const bands: CancelBand[] = [];
  for (const x of raw.slice(0, 8)) {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const w = Math.round(Number(o.fromWeeks)), p = Math.round(Number(o.pct));
    if (!Number.isFinite(w) || w < 0 || w > 104 || !Number.isFinite(p) || p < 0 || p > 100) return { error: "Weeks are 0–104 and charges 0–100%" };
    if (bands.some(b => b.fromWeeks === w)) return { error: "Each charge needs its own number of weeks" };
    bands.push({ fromWeeks: w, pct: p });
  }
  bands.sort((a, b) => b.fromWeeks - a.fromWeeks);
  if (bands[bands.length - 1].fromWeeks !== 0) return { error: "Add a charge for less than the shortest notice (0 weeks)" };
  return { bands };
}
/** The cancellation table: "More than 12 weeks before" 25%, "4–12 weeks before" 50%, "Less than 4 weeks before" 100%. */
export function cancellationRows(bands: CancelBand[]): { when: string; pays: string }[] {
  const b = [...bands].sort((x, y) => y.fromWeeks - x.fromWeeks);
  return b.map((band, i) => {
    const wk = (n: number) => `${n} week${n === 1 ? "" : "s"}`;
    const when = b.length === 1 ? "Any time" : i === 0 ? `More than ${wk(band.fromWeeks)} before` : band.fromWeeks === 0 ? `Less than ${wk(b[i - 1].fromWeeks)} before` : `${band.fromWeeks}–${wk(b[i - 1].fromWeeks)} before`;
    return { when, pays: `${band.pct}% of fee` };
  });
}

export const CONTRACT_STATUS = { draft: { label: "Draft", tone: null }, sent: { label: "Sent to sign", tone: "warn" }, signed: { label: "Signed", tone: "good" }, cancelled: { label: "Withdrawn", tone: null } } as const;

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** How the fee reads on the contract: "Set fee £24,000 · 4 payments" or "Weekly fee £1,500, invoiced every 2 weeks in advance". */
export function feeSummary(f: { feeType: string | null; fee: number | null; feeWeekly: number | null; feeEvery: number | null; feeInAdvance: boolean; payments: number }): string {
  if (f.feeType === "weekly" && f.feeWeekly) return `Weekly fee ${gbp(f.feeWeekly)}, invoiced every ${f.feeEvery && f.feeEvery > 1 ? `${f.feeEvery} weeks` : "week"} ${f.feeInAdvance ? "in advance" : "for weeks worked"}`;
  if (f.fee) return `Set fee ${gbp(f.fee)}${f.payments ? ` · ${f.payments} payment${f.payments === 1 ? "" : "s"}` : ""}`;
  return "To be agreed";
}

/** The contract as the client reads and signs it: the particulars, then the T&Cs with the cancellation schedule. */
export function contractBody(p: { event: string; type: string; client: string; contact: string | null; place: string | null; dates: string; fee: string; terms: string; termsVersion: number; bands: CancelBand[] }): string {
  const sched = cancellationRows(p.bands).map(r => `  ${r.when}: ${r.pays}`).join("\n");
  return [
    `Event management contract`,
    ``,
    `Between Production Solutions Group ("PSG") and ${p.client}${p.contact && p.contact !== p.client ? ` (contact: ${p.contact})` : ""} ("you").`,
    ``,
    `The event: ${p.event} (${p.type})`,
    `Where: ${p.place || "To be confirmed"}`,
    `When: ${p.dates}`,
    `Our fee: ${p.fee}`,
    `Client funds: the event budget is paid to PSG and held as your agent, to pay suppliers at cost. It is not PSG income and is kept apart from the fee.`,
    ``,
    `PSG Event Terms and Conditions${p.termsVersion ? ` (version ${p.termsVersion})` : " (starter wording)"}`,
    ``,
    p.terms.replace(/8\.3 /, `Cancellation schedule (share of our fee):\n${sched}\n8.3 `),
  ].join("\n");
}
/** A variation: what changes, and its effect on the fee. */
export function variationBody(p: { event: string; client: string; number: number; description: string; amount: number | null; contractSigned: string | null }): string {
  return [
    `Variation ${p.number} to the event management contract`,
    ``,
    `Event: ${p.event}. Between Production Solutions Group ("PSG") and ${p.client}.`,
    p.contractSigned ? `This changes the contract signed on ${p.contractSigned}. Everything else in the contract stays the same.` : `Everything else in the contract stays the same.`,
    ``,
    `What changes:`,
    p.description,
    ``,
    `Effect on our fee: ${p.amount == null || p.amount === 0 ? "none" : `${p.amount > 0 ? "plus" : "minus"} ${gbp(Math.abs(p.amount))} (before VAT)`}`,
  ].join("\n");
}

export const INSURANCE_STATUS = { none: "Not arranged", quote: "Quote in", bound: "In place", not_needed: "Not needed" } as const;
export const CLIENT_COVER_STATUS = { needed: "Certificate needed", received: "Received", not_needed: "Not needed" } as const;
export type EventInsurance = {
  cancellation: { status: keyof typeof INSURANCE_STATUS; insurer: string; amount: number | null; policy: string };
  client: { status: keyof typeof CLIENT_COVER_STATUS; insurer: string; expires: string | null };
};
export function cleanInsurance(raw: unknown): EventInsurance {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const c = b.cancellation && typeof b.cancellation === "object" ? (b.cancellation as Record<string, unknown>) : {};
  const k = b.client && typeof b.client === "object" ? (b.client as Record<string, unknown>) : {};
  const amt = c.amount === "" || c.amount == null ? null : Number(c.amount);
  const exp = typeof k.expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k.expires) ? k.expires : null;
  return {
    cancellation: { status: typeof c.status === "string" && c.status in INSURANCE_STATUS ? (c.status as EventInsurance["cancellation"]["status"]) : "none", insurer: txt(c.insurer, 120), amount: amt != null && Number.isFinite(amt) && amt >= 0 ? amt : null, policy: txt(c.policy, 120) },
    client: { status: typeof k.status === "string" && k.status in CLIENT_COVER_STATUS ? (k.status as EventInsurance["client"]["status"]) : "needed", insurer: txt(k.insurer, 120), expires: exp },
  };
}
export type PsgCover = { insurer: string; cover: string; expires: string | null };
/** The insurance table: PSG's public liability, event cancellation, the client's cover, supplier certificates. */
export function insuranceRows(psg: PsgCover | null, ins: EventInsurance, certs: { total: number; ok: number }, today: string): { cover: string; detail: string; status: string; tone: "good" | "warn" | "bad" | null }[] {
  const dm = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const pl = !psg?.cover && !psg?.expires ? { detail: "Add PSG's cover in Events › Set up", status: "Not set", tone: "bad" as const }
    : { detail: [psg.insurer, psg.cover, psg.expires ? `to ${dm(psg.expires)}` : null].filter(Boolean).join(" · "), status: !psg.expires ? "No expiry date" : psg.expires < today ? "Expired" : "In date", tone: !psg.expires ? ("warn" as const) : psg.expires < today ? ("bad" as const) : ("good" as const) };
  const c = ins.cancellation, k = ins.client;
  return [
    { cover: "PSG public liability", ...pl },
    { cover: "Event cancellation", detail: [c.insurer, c.amount != null ? gbp(c.amount) : null, c.policy].filter(Boolean).join(" · ") || "Recommended for weather and other cancellation", status: INSURANCE_STATUS[c.status], tone: c.status === "bound" ? "good" : c.status === "quote" ? "warn" : c.status === "not_needed" ? null : "bad" },
    { cover: "Client's own cover", detail: [k.insurer, k.expires ? `to ${dm(k.expires)}` : null].filter(Boolean).join(" · ") || "Certificate needed", status: k.status === "received" && k.expires && k.expires < today ? "Expired" : k.status === "needed" ? "Missing" : CLIENT_COVER_STATUS[k.status], tone: k.status === "received" ? (k.expires && k.expires < today ? "bad" : "good") : k.status === "needed" ? "bad" : null },
    { cover: "Supplier certificates", detail: certs.total ? `${certs.ok} of ${certs.total} in date` : "No suppliers booked yet", status: certs.total === 0 ? "–" : certs.ok === certs.total ? "All in" : `${certs.total - certs.ok} missing`, tone: certs.total === 0 ? null : certs.ok === certs.total ? "good" : "bad" },
  ];
}

// ── Stage 2.6 (19 Dec 2026, mock-up "Enquiries and venue holds") ──
/** A website form post that's for the events team: service, enquiryType or interest "events". */
export const isEventsEnquiry = (b: Record<string, unknown>) => ["service", "enquiryType", "interest"].some(k => typeof b[k] === "string" && /^events?$/i.test((b[k] as string).trim()));
export type EnquiryInput = { name: string; organisation: string | null; email: string | null; phone: string | null; eventType: string | null; eventDate: string | null; whenText: string | null; guests: number | null; message: string | null };
/** The events bits of an enquiry: the type (a key or a label like "Wedding"), the date (YYYY-MM-DD, or YYYY-MM / words kept as words) and guests. */
export function cleanEnquiry(b: Record<string, unknown>): { error: string } | { e: EnquiryInput } {
  const s = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
  const name = s(b.name, 120);
  if (!name) return { error: "Who is it from? A name is needed" };
  const email = s(b.email, 200)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address doesn't look right" };
  const phone = s(b.phone, 40);
  const rawType = s(b.eventType, 60)?.toLowerCase() ?? null;
  const typeByWord: Record<string, string> = { wedding: "private", party: "private", gala: "charity", fundraiser: "charity", charity: "charity", festival: "outdoor", outdoor: "outdoor", fair: "community", community: "community", council: "community", dinner: "awards", award: "awards", conference: "conference", exhibition: "stand", stand: "stand" };
  const eventType = rawType ? EVENT_TYPES.find(t => t.key === rawType || t.label.toLowerCase() === rawType)?.key ?? Object.entries(typeByWord).find(([w]) => rawType.includes(w))?.[1] ?? null : null;
  const rawDate = s(b.eventDate ?? b.date, 60);
  const eventDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !Number.isNaN(Date.parse(rawDate)) ? rawDate : null;
  const month = rawDate && /^\d{4}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : null;
  const g = Math.round(Number(b.guests));
  const what = rawType && !eventType ? s(b.eventType, 60) : null; // a kind we don't have: kept in the message
  const message = [what ? `Event: ${what}` : null, s(b.message ?? b.enquiry, 5000)].filter(Boolean).join("\n") || null;
  return { e: { name, organisation: s(b.organisation ?? b.company, 160), email, phone, eventType, eventDate, whenText: eventDate ? null : month ?? rawDate, guests: Number.isFinite(g) && g > 0 && g < 1_000_000 ? g : null, message } };
}
/** "Wedding, 120 guests" / "Conference, 2 days" style line for the list. */
export function enquiryLine(e: { eventType: string | null; guests: number | null; organisation: string | null }) {
  const t = e.eventType ? EVENT_TYPES.find(x => x.key === e.eventType)?.label ?? "Event" : "Event";
  return [t, e.guests ? `${e.guests.toLocaleString("en-GB")} guests` : null].filter(Boolean).join(", ");
}
/** The list's status: New (not opened), Draft quote, Quote sent, Won, Lost, Event set up, Closed. */
export function enquiryStatus(e: { seenAt: Date | string | null; closedAt: Date | string | null; eventRecordId: number | null }, quote: { status: string } | null): { label: string; tone: "good" | "warn" | "bad" | null } {
  if (e.eventRecordId) return { label: "Event set up", tone: "good" };
  if (quote?.status === "accepted") return { label: "Won", tone: "good" };
  if (quote?.status === "declined") return { label: "Lost", tone: null };
  if (e.closedAt) return { label: "Closed", tone: null };
  if (quote?.status === "sent") return { label: "Quote sent", tone: "warn" };
  if (!e.seenAt) return { label: "New", tone: "bad" };
  return { label: "Draft quote", tone: null };
}
export const HOLD_STATUS = { held: "Held", confirmed: "Confirmed", released: "Released" } as const;
export const HOLD_REMIND_DAYS = 3;
/** When a hold ends, as the list shows it: "In 3 days", "Tomorrow", "Today", "Ended 2 days ago", "Confirmed". */
export function holdEnds(h: { status: string; expiresAt: string | null }, today: string): { label: string; tone: "good" | "warn" | "bad" | null; days: number | null } {
  if (h.status === "confirmed") return { label: "Confirmed", tone: "good", days: null };
  if (h.status === "released") return { label: "Released", tone: null, days: null };
  if (!h.expiresAt) return { label: "No end date", tone: "warn", days: null };
  const days = Math.round((Date.parse(`${h.expiresAt.slice(0, 10)}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  const label = days < 0 ? `Ended ${-days} day${days === -1 ? "" : "s"} ago` : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
  return { label, tone: days <= HOLD_REMIND_DAYS ? "bad" : days <= 10 ? "warn" : null, days };
}
