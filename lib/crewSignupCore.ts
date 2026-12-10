// Replacing TeamTrack, stage 1c (7 Dec 2026): the public "join our crew" form. No private details here
// (those are asked for only once someone is approved). No database here, so the tests use it directly.
import { cleanSkills, isWorksFor, type WorksFor } from "./crewCore.ts";

export const SIGNUP_TYPES = { freelancer: "Freelancer (I invoice)", crew: "Crew (paid by self-bill)", unsure: "Not sure yet" } as const;
export type SignupType = keyof typeof SIGNUP_TYPES;
/** A confirm link works this long; after that they sign up again. */
export const CONFIRM_DAYS = 7;
/** The link to add private details after approval works this long. */
export const DETAILS_DAYS = 14;
/** Each address (IP) may send this many an hour. */
export const SIGNUPS_PER_HOUR = 3;

const EMAIL = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i;
export const signupEmail = (v: unknown) => { const e = String(v ?? "").trim().toLowerCase(); return EMAIL.test(e) && e.length <= 200 ? e : null; };

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

export type SignupInput = {
  name: string; email: string; phone: string | null; discipline: string; skills: string[];
  workerType: SignupType; worksFor: WorksFor; company: string | null; basedIn: string | null; message: string | null;
};

/** Checks the public form. Only what's needed to decide whether to add them. */
export function readSignup(b: Record<string, unknown>): { signup: SignupInput } | { error: string } {
  const name = text(b.name, 80);
  if (!name) return { error: "Add your name" };
  const email = signupEmail(b.email);
  if (!email) return { error: "That email address doesn't look right" };
  const discipline = text(b.discipline, 40);
  if (!discipline) return { error: "Say what you mainly do" };
  const phone = text(b.phone, 30);
  if (phone && !/^[+\d][\d ()-]{6,}$/.test(phone)) return { error: "That phone number doesn't look right" };
  if (b.agree !== true && b.agree !== "on" && b.agree !== "true") return { error: "Tick the box to say we can keep these details" };
  const type = typeof b.workerType === "string" && Object.prototype.hasOwnProperty.call(SIGNUP_TYPES, b.workerType) ? (b.workerType as SignupType) : "unsure";
  const skillsRaw = Array.isArray(b.skills) ? b.skills : typeof b.skills === "string" ? b.skills.split(",") : [];
  const message = typeof b.message === "string" && b.message.trim() ? b.message.trim().slice(0, 1000) : null;
  return {
    signup: {
      name, email, phone, discipline, skills: cleanSkills(skillsRaw) ?? [],
      workerType: type, worksFor: isWorksFor(b.worksFor) ? b.worksFor : "psg",
      company: text(b.company, 80), basedIn: text(b.basedIn, 60), message,
    },
  };
}

/** Is a confirm link still good? */
export const confirmOpen = (createdAt: Date, now = new Date()) => now.getTime() - createdAt.getTime() <= CONFIRM_DAYS * 86_400_000;

// ── TWS freelancer form (10 Dec 2026, /join-tws) ─────────────────────────────────────────────────
// The workshop asks more than the PSG forms: trade, tickets with expiry, machines used before, own
// tools and transport, insurance held (yes/no and expiry only; the certificate comes on the private
// details link after approval) and when they're free. No day rate and no right to work here.

/** Workshop trades, offered as the "main trade" list (they can still type their own). */
export const TWS_TRADES = [
  "Scenic Carpenter", "Joiner", "Metalworker / Welder", "Fabricator", "Scenic Artist", "CNC Operator",
  "Props Maker", "Sculptor / Carver", "Upholsterer / Soft Furnishings", "Finisher / Painter", "Workshop Assistant", "Driver",
] as const;
export const TWS_AVAILABILITY = { weekdays: "Weekdays", evenings: "Evenings and nights", weekends: "Weekends", shortNotice: "At short notice" } as const;
export type TwsAvailability = keyof typeof TWS_AVAILABILITY;
export const TWS_TRAVEL = { local: "Under 30 minutes from Stoke", hour: "Up to an hour away", further: "Further, happy to travel", stay: "Further, would need to stay over" } as const;
export type TwsTravel = keyof typeof TWS_TRAVEL;

export type TwsTicket = { typeId: number | null; name: string; expiresAt: string | null };
export type TwsDetails = {
  tickets: TwsTicket[]; machineIds: number[];
  ownTools: boolean; ownPowerTools: boolean; licence: boolean; ownVan: boolean;
  insurance: boolean; insuranceExpiry: string | null;
  availability: TwsAvailability[]; travel: TwsTravel | null;
};
export const NO_TWS: TwsDetails = { tickets: [], machineIds: [], ownTools: false, ownPowerTools: false, licence: false, ownVan: false, insurance: false, insuranceExpiry: null, availability: [], travel: null };

const has = (o: object, k: unknown) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
const yes = (v: unknown) => v === true || v === "true" || v === "on";
/** A yyyy-mm-dd date, or null when blank; "bad" when filled in but not a real date. */
function day(v: unknown): string | null | "bad" {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "bad";
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? "bad" : v;
}

/**
 * Checks the TWS part of the form. typeNames: the ticket types on offer (id → name), machineIds: the
 * TWS machines on offer; anything else sent is dropped. "Other" tickets are typed in (name, no id).
 */
export function readTwsDetails(raw: unknown, typeNames: Map<number, string>, machineIds: Set<number>): { tws: TwsDetails } | { error: string } {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const tickets: TwsTicket[] = [];
  const seen = new Set<string>();
  for (const t of Array.isArray(b.tickets) ? b.tickets.slice(0, 30) : []) {
    if (!t || typeof t !== "object") continue;
    const x = t as Record<string, unknown>;
    const id = typeof x.typeId === "number" && typeNames.has(x.typeId) ? x.typeId : null;
    const name = id != null ? typeNames.get(id)! : text(x.name, 60);
    if (!name || seen.has(name.toLowerCase())) continue;
    const exp = day(x.expiresAt);
    if (exp === "bad") return { error: `Check the expiry date for ${name}` };
    seen.add(name.toLowerCase());
    tickets.push({ typeId: id, name, expiresAt: exp });
  }
  const machines = [...new Set((Array.isArray(b.machineIds) ? b.machineIds : []).filter((m): m is number => typeof m === "number" && machineIds.has(m)))];
  const insurance = yes(b.insurance);
  const insExp = insurance ? day(b.insuranceExpiry) : null;
  if (insExp === "bad") return { error: "Check the date your insurance runs out" };
  const availability = [...new Set((Array.isArray(b.availability) ? b.availability : []).filter((a): a is TwsAvailability => has(TWS_AVAILABILITY, a)))];
  return {
    tws: {
      tickets, machineIds: machines,
      ownTools: yes(b.ownTools), ownPowerTools: yes(b.ownPowerTools), licence: yes(b.licence), ownVan: yes(b.ownVan),
      insurance, insuranceExpiry: insExp, availability, travel: has(TWS_TRAVEL, b.travel) ? (b.travel as TwsTravel) : null,
    },
  };
}

/** Reads what's saved on a sign-up (bad or old JSON gives nothing). */
export function parseTws(s: string | null | undefined): TwsDetails | null {
  if (!s || s === "{}") return null;
  try { const v = JSON.parse(s); return v && typeof v === "object" && Array.isArray(v.tickets) ? { ...NO_TWS, ...v } : null; } catch { return null; }
}

const ukDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Plain lines for the Sign-ups list and the crew notes. machineNames: id → name. */
export function twsLines(t: TwsDetails, machineNames: Map<number, string>): string[] {
  const kit = [t.ownTools && "own hand tools", t.ownPowerTools && "own power tools", t.licence && "full driving licence", t.ownVan && "own van"].filter(Boolean);
  const machines = t.machineIds.map(id => machineNames.get(id)).filter(Boolean);
  return [
    t.tickets.length ? `Tickets: ${t.tickets.map(k => (k.expiresAt ? `${k.name} (to ${ukDate(k.expiresAt)})` : k.name)).join(", ")}.` : "Tickets: none given.",
    machines.length ? `Has used: ${machines.join(", ")}.` : null,
    kit.length ? `Brings: ${kit.join(", ")}.` : null,
    t.insurance ? `Public liability insurance: yes${t.insuranceExpiry ? `, runs out ${ukDate(t.insuranceExpiry)}` : ""} (certificate to follow).` : "Public liability insurance: not yet.",
    t.availability.length || t.travel ? `Free: ${[t.availability.map(a => TWS_AVAILABILITY[a]).join(", "), t.travel ? TWS_TRAVEL[t.travel] : null].filter(Boolean).join(". ")}.` : null,
  ].filter((l): l is string => !!l);
}
