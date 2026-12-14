// Production riders (14 Dec 2026, Toby): a show's technical rider, laid out like PSG's own (Curious
// Incident V5.0, Prima Facie v5, Inspector Morse HOG v6). The rider is a list of sections in print order;
// most are text, a few are tables kept as their own lists (touring company, running times, crew calls,
// power) or filled in from the Hub (contacts, tour needs). No imports, so the browser, the server and the
// tests all share it.

export const SECTION_KINDS = ["text", "company", "running", "crew", "power", "contacts", "needs"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

/** A section of the rider. key marks a template section (haulage, lighting…) so fills and the AI reader find it. */
export type RiderSection = { id: string; kind: SectionKind; key: string | null; title: string; body: string; hidden: boolean; newPage?: boolean };

/** PSG's riders start these sections on a fresh page (Curious, Prima Facie and Morse all do): the crew
 *  call, then haulage, each department, other information and the contact list. The rest run on. */
export const NEW_PAGE_KEYS = new Set(["crew", "haulage", "scenic", "lighting", "sound", "video", "wardrobe", "other", "contacts"]);
/** Whether a section starts on a new page in the PDF: its own tick if set, else PSG's usual layout. */
export const startsPage = (s: Pick<RiderSection, "key" | "newPage">) => s.newPage ?? (s.key != null && NEW_PAGE_KEYS.has(s.key));
export type CompanyLine = { id: string; count: number | null; role: string };
export type RunningLine = { id: string; label: string; text: string };
export const CREW_PHASES = ["load_in", "show", "load_out", "other"] as const;
export type CrewPhase = (typeof CREW_PHASES)[number];
export const PHASE_LABEL: Record<CrewPhase, string> = { load_in: "Load in", show: "Show call", load_out: "Load out", other: "Other call" };
export type CrewDeptLine = { dept: string; count: number };
/** One call: "MONDAY 14:00 – 21:00", its numbers by department, and a note under it. */
export type CrewCall = { id: string; phase: CrewPhase; when: string; lines: CrewDeptLine[]; note: string };
export type PowerLine = { id: string; dept: string; supply: string };

export type RiderData = {
  title: string;
  tourLabel: string;
  sections: RiderSection[];
  company: CompanyLine[];
  running: RunningLine[];
  crewCalls: CrewCall[];
  power: PowerLine[];
  notesPage: boolean;
};

export const LIMITS = { title: 120, tourLabel: 120, sectionTitle: 120, body: 20000, sections: 60, rows: 80, crewLines: 20, short: 200 } as const;
export const CREW_DEPTS = ["Stage", "Flys", "LX / Video", "LX", "Video", "Sound", "Duty Tech", "Wardrobe", "Automation", "Riggers"] as const;

let seq = 0;
export const newId = (p = "s") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ── PSG's standard template ──

const AGREEMENT = `This rider (the "Rider") forms an integral part of the Agreement between the Company and the Venue in respect of the Show and cannot be changed or altered in any form unless agreed upon in writing by the Company.
This Rider has been formulated to assist in the smooth running of the Show. If any of the following clauses cannot be adhered to please contact the Production Management team in advance so problems can be resolved to the satisfaction of both parties.
All defined terms used herein have the same meaning as set forth in the Agreement unless otherwise defined in the Rider.`;

const CREW_TEXT = `Please see the schedule for call times and local variations to these times/staffing levels.
In order to maintain the quality of the show we ask that the show crew remain the same throughout our residency in the venue. If there is a change of staff, we would expect there to be a handover of at least one performance at no cost to the producer. All unavoidable changes of staff during the week should be made known to the CSM on the first day, if not in advance.
Show crew will be required to wear full blacks for performances.
Please Note: This is the minimum call but may alter depending on the venue.`;

const PRESET = `We require access to the theatre 2.5 hours before each performance. We will require the stage to be swept and mopped, and Wardrobe Village and Backstage Areas to be vacuumed during rig checks.
Provisional schedule for non-get in days (assuming a 19:30 performance):
17:00 Power on and Iron
Rig Check (please ensure the Duty Tech can fly and is available for any swapping of fixtures)
Sweep and Mop
17:30 Stage Management Reset
18:30 Full Company onstage for Warm Up
18:55 Auditorium handed over to theatre management to open the house
A full show crew call with any additional calls (e.g. for maintenance, cover rehearsals) will be confirmed in advance by the Company Manager.`;

const HAULAGE = `The show is being moved by:
Contact Number:
The show travels in:
Please ensure that the loading area and dock doors are free and clear of vehicles and obstructions prior to arrival.
If a dead's trailer is required, our ideal is for it to stay at the venue. Please advise if this is not possible.`;

const SCENIC = `Production Carpenter:
Build By:
All materials are deemed inherent / Class 1 / DFR / NDFR or treated with an appropriate agent.
Please ensure that wings and crossovers are completely clear before the production arrives.`;

const LIGHTING = `Lighting Designer:
Production Electrician:
Equipment supplier:
Account Manager:`;

const SOUND = `Sound Designer:
Production Sound Engineer:
Equipment supplier:
Account Manager:`;

const VIDEO = `Video Designer:
Equipment supplier:
Account Manager:`;

const WARDROBE = `Head of Wardrobe:
Access to laundry / wardrobe facilities from 4.5 hours before the first show of the day.
(10am on a matinee day, 3pm on a one show day. Assuming standard performance times)
We tour a hot box and will require access to washing machines and tumble driers. These should be unlocked at no extra cost to the production for the duration of the production's run.`;

const OTHER = `The CSM and Producers will require nightly box office figures. Please ensure the Duty Manager / Box Office forwards these before the end of each performance.
Risk Assessments for all the above elements are included in the full Health and Safety File available from our Company Manager, copies are available upon request.
Stage wings and backstage areas should be clear of personnel unless carrying out show duties during performances.
Stage wings should not be used as cross overs for non-essential show staff from 1.5 hours prior to curtain and during performances.
TRIGGER WARNINGS
ACCESS REQUIREMENTS
LATE COMERS
*PLEASE NOTE, WE ENDEAVOUR TO TOUR WITHIN THE TMA/BECTU CODE OF CONDUCT AND ARE HAPPY TO DISCUSS ANY IMPLICATIONS FROM THIS, OR MATTERS ARISING DURING OUR VISIT.
*FOLLOWING RECEIPT OF THIS RIDER AND SCHEDULES PLEASE COULD YOU PROVIDE A QUOTATION BASED ON THE STAFF HOURS BE SENT TO THE PRODUCTION MANAGEMENT TEAM BY RETURN.`;

const TEMPLATE: [SectionKind, string, string, string, boolean?][] = [
  ["text", "agreement", "Agreement", AGREEMENT],
  ["company", "company", "Touring company", ""],
  ["running", "running", "Estimated running times", ""],
  ["crew", "crew", "Crew call", CREW_TEXT],
  ["text", "preset", "Standard pre-set on non-get in days", PRESET],
  ["power", "power", "Power requirements", ""],
  ["text", "control", "LX and sound control positions", ""],
  ["text", "sfx", "Special FX and licensing", ""],
  ["text", "haulage", "Haulage", HAULAGE],
  ["needs", "needs", "What the show needs from the venue", "", true],
  ["text", "scenic", "Scenic", SCENIC],
  ["text", "lighting", "Lighting", LIGHTING],
  ["text", "sound", "Sound", SOUND],
  ["text", "video", "Video", VIDEO],
  ["text", "wardrobe", "Wardrobe", WARDROBE],
  ["text", "other", "Other information", OTHER],
  ["contacts", "contacts", "Tour contact list", ""],
];

/** The sections the AI reader (stage 6) can put words in: the template's text sections, and the words
 *  around the crew call numbers. */
export const READ_KEYS = [
  ...TEMPLATE.filter(([kind]) => kind === "text").map(([, key, title]) => ({ key, title })),
  { key: "crew", title: "Crew call (the words around the numbers)" },
];

/** A new rider from PSG's standard template. */
export function templateRider(): RiderData {
  return {
    title: "TECHNICAL RIDER",
    tourLabel: "",
    sections: TEMPLATE.map(([kind, key, title, body, hidden]) => ({ id: newId(), kind, key, title, body, hidden: !!hidden })),
    company: [
      ["Performers"], ["Company Stage Manager", 1], ["Stage Management"], ["LX / Video"], ["Sound"], ["Tech Swing"], ["Wardrobe"],
      ["Production Carpenter (moves only)"], ["Production Electrician (moves only)"], ["Production Sound Engineer (moves only)"],
    ].map(([role, count]) => ({ id: newId("c"), role: String(role), count: typeof count === "number" ? count : null })),
    running: [{ id: newId("t"), label: "Act One", text: "" }, { id: newId("t"), label: "Interval", text: "20 minutes" }, { id: newId("t"), label: "Act Two", text: "" }],
    crewCalls: [
      { id: newId("k"), phase: "load_in", when: "MONDAY", lines: [{ dept: "Stage", count: 6 }, { dept: "Flys", count: 2 }, { dept: "LX / Video", count: 4 }, { dept: "Sound", count: 2 }], note: "" },
      { id: newId("k"), phase: "load_in", when: "TUESDAY", lines: [{ dept: "Stage", count: 6 }, { dept: "Flys", count: 2 }, { dept: "LX / Video", count: 4 }, { dept: "Sound", count: 2 }], note: "" },
      { id: newId("k"), phase: "show", when: "", lines: [{ dept: "Duty Tech", count: 1 }, { dept: "Flys", count: 1 }], note: "Both called 2.5 hours prior to the first performance of the day." },
      { id: newId("k"), phase: "load_out", when: "", lines: [{ dept: "Stage", count: 6 }, { dept: "Flys", count: 2 }, { dept: "LX / Video", count: 4 }, { dept: "Sound", count: 2 }], note: "" },
    ],
    power: [{ id: newId("p"), dept: "Lighting", supply: "" }, { id: newId("p"), dept: "Video", supply: "" }, { id: newId("p"), dept: "Sound", supply: "" }],
    notesPage: true,
  };
}

/** A copy of another show's rider: the same words and tables with fresh ids for the tables (sections keep
 *  theirs, so a copied section is still the same section). */
export function copyRider(from: RiderData): RiderData {
  return {
    ...from,
    sections: from.sections.map(s => ({ ...s })),
    company: from.company.map(c => ({ ...c, id: newId("c") })),
    running: from.running.map(r => ({ ...r, id: newId("t") })),
    crewCalls: from.crewCalls.map(c => ({ ...c, id: newId("k"), lines: c.lines.map(l => ({ ...l })) })),
    power: from.power.map(p => ({ ...p, id: newId("p") })),
  };
}

// ── Cleaning what the page sends ──

export class RiderInputError extends Error {}
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
const idOf = (v: unknown, p: string) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : newId(p));
const arr = (v: unknown, label: string, max: number = LIMITS.rows): unknown[] => {
  if (v == null) return [];
  if (!Array.isArray(v)) throw new RiderInputError(`${label} didn't come through`);
  if (v.length > max) throw new RiderInputError(`${label}: at most ${max}`);
  return v;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
function count(v: unknown, label: string): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new RiderInputError(`${label}: use a whole number from 0 to 999`);
  return n;
}

export function cleanSections(v: unknown): RiderSection[] {
  const seen = new Set<string>();
  return arr(v, "Sections", LIMITS.sections).map(raw => {
    const s = obj(raw);
    const kind = (SECTION_KINDS as readonly string[]).includes(String(s.kind)) ? (s.kind as SectionKind) : "text";
    let id = idOf(s.id, "s");
    if (seen.has(id)) id = newId("s");
    seen.add(id);
    const title = str(s.title, LIMITS.sectionTitle);
    if (!title) throw new RiderInputError("Every section needs a heading");
    const key = typeof s.key === "string" && /^[a-z_]{1,20}$/.test(s.key) ? s.key : null;
    return { id, kind, key, title, body: str(s.body, LIMITS.body), hidden: s.hidden === true, ...(typeof s.newPage === "boolean" ? { newPage: s.newPage } : {}) };
  });
}
export const cleanCompany = (v: unknown): CompanyLine[] =>
  arr(v, "Touring company").map(raw => { const c = obj(raw); return { id: idOf(c.id, "c"), count: count(c.count, "Touring company"), role: str(c.role, LIMITS.short) }; }).filter(c => c.role);
export const cleanRunning = (v: unknown): RunningLine[] =>
  arr(v, "Running times").map(raw => { const r = obj(raw); return { id: idOf(r.id, "t"), label: str(r.label, LIMITS.short), text: str(r.text, LIMITS.short) }; }).filter(r => r.label || r.text);
export const cleanPower = (v: unknown): PowerLine[] =>
  arr(v, "Power").map(raw => { const p = obj(raw); return { id: idOf(p.id, "p"), dept: str(p.dept, LIMITS.short), supply: str(p.supply, LIMITS.short) }; }).filter(p => p.dept || p.supply);
export function cleanCrewCalls(v: unknown): CrewCall[] {
  return arr(v, "Crew calls").map(raw => {
    const c = obj(raw);
    const phase = (CREW_PHASES as readonly string[]).includes(String(c.phase)) ? (c.phase as CrewPhase) : "other";
    const lines = arr(c.lines, "Crew call departments", LIMITS.crewLines).map(l => {
      const o = obj(l);
      return { dept: str(o.dept, 60), count: count(o.count, "Crew numbers") ?? 0 };
    }).filter(l => l.dept && l.count > 0);
    return { id: idOf(c.id, "k"), phase, when: str(c.when, LIMITS.short), lines, note: str(c.note, 2000) };
  });
}

/** The whole rider as the page sends it; throws RiderInputError with a plain message. */
export function parseRider(body: Record<string, unknown>): RiderData {
  const title = str(body.title, LIMITS.title) || "TECHNICAL RIDER";
  return {
    title,
    tourLabel: str(body.tourLabel, LIMITS.tourLabel),
    sections: cleanSections(body.sections),
    company: cleanCompany(body.company),
    running: cleanRunning(body.running),
    crewCalls: cleanCrewCalls(body.crewCalls),
    power: cleanPower(body.power),
    notesPage: body.notesPage !== false,
  };
}

// ── Filled in from the Hub (stage 2) ──

/** Who is on the tour contact list, in order: "contact:12" (the show's Contacts) or "user:3" (PSG team),
 *  with the role to print when it should differ from theirs. */
export type RiderContactPick = { key: string; role: string };
export type ContactOption = { key: string; group: "Contacts" | "PSG team"; name: string; role: string | null; company: string | null; email: string | null; phone: string | null };
export type RiderContact = ContactOption & { printRole: string };

export function cleanContactPicks(v: unknown): RiderContactPick[] {
  const seen = new Set<string>();
  return arr(v, "Contact list").flatMap(raw => {
    const o = obj(raw);
    const key = typeof o.key === "string" && /^(contact|user):\d{1,9}$/.test(o.key) ? o.key : null;
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ key, role: str(o.role, LIMITS.short) }];
  });
}
/** The picked people as they print, in the picked order; anyone no longer on the show is left out. */
export function resolveContacts(picks: RiderContactPick[], options: ContactOption[]): RiderContact[] {
  const byKey = new Map(options.map(o => [o.key, o]));
  return picks.flatMap(p => {
    const o = byKey.get(p.key);
    return o ? [{ ...o, printRole: p.role || o.role || (o.group === "PSG team" ? "Production Management" : "") }] : [];
  });
}

export type HaulageInfo = { haulageCompany: string; vehicleInfo: string | null };
/** The haulage section with the haulier and trucks from the show's Haulage: the "moved by" and "travels in"
 *  lines are filled (or added at the top); everything else is kept as written. */
export function fillHaulage(body: string, moves: HaulageInfo[]): string {
  const uniq = (xs: (string | null)[]) => [...new Set(xs.map(x => (x ?? "").trim()).filter(Boolean))];
  const companies = uniq(moves.map(m => m.haulageCompany));
  const vehicles = uniq(moves.map(m => m.vehicleInfo));
  if (!companies.length && !vehicles.length) return body;
  const lines = body.split("\n");
  const put = (re: RegExp, text: string | null, at: number) => {
    if (!text) return;
    const i = lines.findIndex(l => re.test(l.trim()));
    if (i >= 0) lines[i] = text; else lines.splice(Math.min(at, lines.length), 0, text);
  };
  put(/^the show is being moved by/i, companies.length ? `The show is being moved by: ${companies.join(", ")}` : null, 0);
  put(/^the show travels in/i, vehicles.length ? `The show travels in: ${vehicles.join(", ")}` : null, 1);
  return lines.join("\n");
}

// ── A venue's own version (stage 3) ──

export const VENUE_NOTE_MAX = 4000;
/** A venue's notes by section id: only the rider's sections, trimmed, empty ones dropped. */
export function cleanVenueNotes(v: unknown, sectionIds: string[]): Record<string, string> {
  const known = new Set(sectionIds);
  const out: Record<string, string> = {};
  for (const [k, raw] of Object.entries(obj(v))) {
    if (!known.has(k)) continue;
    const t = str(raw, VENUE_NOTE_MAX);
    if (t) out[k] = t;
  }
  return out;
}
/** The rider as one venue gets it: its own crew calls if it has them. */
export function riderForVenue(r: RiderData, venue: { crewCalls: CrewCall[] | null } | null): RiderData {
  return venue?.crewCalls ? { ...r, crewCalls: venue.crewCalls } : r;
}

// ── Sending (stage 4) ──

export const riderFilename = (productionName: string, version: number, venueName?: string | null) =>
  `technical-rider-${productionName}${venueName ? `-${venueName}` : ""}-v${version}.pdf`.replace(/[^A-Za-z0-9.-]+/g, "-").replace(/-+/g, "-").toLowerCase();

/** The Advancing board after sending: a venue still in Triage moves to "Rider released"; one further on stays put. */
export const releasedStatus = (current: string | null | undefined) => (!current || current === "triage" ? "rider_released" : current);

// ── Venue replies (stage 5) ──

export const REPLY_STATUSES = ["ok", "problem", "note"] as const;
export type ReplyStatus = (typeof REPLY_STATUSES)[number];
export const REPLY_LABEL: Record<ReplyStatus, string> = { ok: "OK", problem: "Problem", note: "Note" };
export const REPLY_TEXT_MAX = 2000;
export type ReplyInput = { sectionId: string; status: ReplyStatus; text: string | null; name: string };

/** A venue's answer to one section, as typed on the link: a problem or a note needs words; OK may have none. */
export function cleanReply(v: unknown, sectionIds: string[]): ReplyInput {
  const o = obj(v);
  const sectionId = typeof o.sectionId === "string" && sectionIds.includes(o.sectionId) ? o.sectionId : null;
  if (!sectionId) throw new RiderInputError("Pick a section of the rider");
  if (!(REPLY_STATUSES as readonly string[]).includes(String(o.status))) throw new RiderInputError("Pick OK, Problem or Note");
  const status = o.status as ReplyStatus;
  const text = str(o.text, REPLY_TEXT_MAX) || null;
  if (status !== "ok" && !text) throw new RiderInputError(status === "problem" ? "Say what the problem is" : "Type your note");
  const name = str(o.name, 80);
  if (name.length < 2) throw new RiderInputError("Add your name, so the production team knows who answered");
  return { sectionId, status, text, name };
}

/** The answer that counts for each section: the newest. */
export function latestReplies<T extends { sectionId: string; createdAt: Date | string }>(rows: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const r of rows) {
    const cur = out[r.sectionId];
    if (!cur || new Date(r.createdAt) >= new Date(cur.createdAt)) out[r.sectionId] = r;
  }
  return out;
}

// ── Reading an existing rider (stage 6) ──

/** What the AI read from a rider file, cleaned. Tables come back only if the file has them. */
export type RiderRead = {
  tourLabel: string; company: CompanyLine[]; running: RunningLine[]; crewCalls: CrewCall[]; power: PowerLine[];
  sections: { key: string | null; title: string; body: string }[];
};
export function cleanRiderRead(raw: unknown): RiderRead {
  const o = obj(raw);
  const safe = <T,>(fn: () => T, fb: T) => { try { return fn(); } catch { return fb; } };
  const keys = new Set(READ_KEYS.map(k => k.key));
  const sections = safe(() => arr(o.sections, "Sections", LIMITS.sections), []).flatMap(rawS => {
    const x = obj(rawS);
    const body = str(x.body, LIMITS.body);
    const key = typeof x.key === "string" && keys.has(x.key) ? x.key : null;
    const title = str(x.title, LIMITS.sectionTitle) || READ_KEYS.find(k => k.key === key)?.title || "";
    return body && title ? [{ key, title, body }] : [];
  });
  return {
    tourLabel: str(o.tourLabel, LIMITS.tourLabel),
    company: safe(() => cleanCompany(o.company), []),
    running: safe(() => cleanRunning(o.running), []),
    crewCalls: safe(() => cleanCrewCalls(o.crewCalls), []),
    power: safe(() => cleanPower(o.power), []),
    sections,
  };
}

/** The rider with what was read put in: a template section's wording is replaced by the file's, a section
 *  the template hasn't got is added before the contact list, and a table is replaced only if the file had one.
 *  Contacts and tour needs aren't touched (they come from the Hub). Nothing is saved until staff press Save. */
export function mergeRead(current: RiderData, read: RiderRead): { rider: RiderData; filled: number } {
  let filled = 0;
  const sections = current.sections.map(s => ({ ...s }));
  for (const r of read.sections) {
    const same = sections.find(s => (r.key && s.key === r.key) || (s.kind === "text" && s.title.trim().toLowerCase() === r.title.trim().toLowerCase()));
    if (same) { same.body = r.body; same.hidden = false; }
    else {
      const at = sections.findIndex(s => s.kind === "contacts");
      sections.splice(at >= 0 ? at : sections.length, 0, { id: newId(), kind: "text", key: null, title: r.title, body: r.body, hidden: false });
    }
    filled++;
  }
  const table = <T,>(got: T[], cur: T[]) => { if (got.length) { filled++; return got; } return cur; };
  return {
    rider: {
      ...current,
      tourLabel: read.tourLabel || current.tourLabel,
      sections: sections.slice(0, LIMITS.sections),
      company: table(read.company, current.company),
      running: table(read.running, current.running),
      crewCalls: table(read.crewCalls, current.crewCalls),
      power: table(read.power, current.power),
    },
    filled,
  };
}

// ── Stored as JSON text ──

export function readJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try { const v = JSON.parse(raw); return v ?? fallback; } catch { return fallback; }
}

type Stored = { title: string; tourLabel: string | null; sections: string; company: string; running: string; crewCalls: string; power: string; notesPage: boolean };
/** A saved rider row back to its data (anything unreadable comes back empty, never an error). */
export function fromRow(r: Stored): RiderData {
  const safe = <T,>(fn: () => T, fb: T) => { try { return fn(); } catch { return fb; } };
  return {
    title: r.title, tourLabel: r.tourLabel ?? "",
    sections: safe(() => cleanSections(readJson(r.sections, [])), []),
    company: safe(() => cleanCompany(readJson(r.company, [])), []),
    running: safe(() => cleanRunning(readJson(r.running, [])), []),
    crewCalls: safe(() => cleanCrewCalls(readJson(r.crewCalls, [])), []),
    power: safe(() => cleanPower(readJson(r.power, [])), []),
    notesPage: r.notesPage,
  };
}
export const toRow = (d: RiderData) => ({
  title: d.title, tourLabel: d.tourLabel || null, sections: JSON.stringify(d.sections), company: JSON.stringify(d.company),
  running: JSON.stringify(d.running), crewCalls: JSON.stringify(d.crewCalls), power: JSON.stringify(d.power), notesPage: d.notesPage,
});

/** The version it will go out as: one up when it has been sent and changed since (as production schedules). */
export const nextVersion = (r: { version: number; sentAt: Date | string | null; changedAt: Date | string | null }) =>
  r.sentAt && r.changedAt && new Date(r.changedAt) > new Date(r.sentAt) ? r.version + 1 : r.version;

/** Crew calls grouped for print: LOAD IN, then SHOW CALL, LOAD OUT, other. */
export function callsByPhase(calls: CrewCall[]) {
  return CREW_PHASES.map(phase => ({ phase, label: PHASE_LABEL[phase], calls: calls.filter(c => c.phase === phase) })).filter(g => g.calls.length);
}

/** A text line printed as a sub-heading: short and in capitals ("TRIGGER WARNINGS"), or ending in a colon ("Ball Drop:"). */
export function isSubHeading(line: string) {
  const t = line.trim();
  if (!t || t.length > 60) return false;
  if (/:$/.test(t)) return true;
  return /[A-Z]/.test(t) && t === t.toUpperCase() && !/^\*/.test(t) && t.split(/\s+/).length <= 6;
}

// ── Pictures (14 Dec 2026): drawings and photos under a section, e.g. the sound mix position ──

export const PICTURE_LIMITS = { perSection: 12, perRider: 60, caption: 200 };
export type RiderPictureInfo = { id: number; sectionId: string; caption: string; width: number; height: number; url: string };

/** Check what the page sent with a picture: the section it's under, its caption and its size in pixels. */
export function cleanPictureMeta(raw: unknown): { sectionId: string; caption: string; width: number; height: number } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sectionId = typeof b.sectionId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.sectionId) ? b.sectionId : "";
  if (!sectionId) throw new RiderInputError("Pick the section the picture goes under");
  const px = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 20000 ? v : 0);
  const width = px(b.width), height = px(b.height);
  if (!width || !height) throw new RiderInputError("That picture didn't open. Try a JPEG or PNG");
  return { sectionId, caption: str(b.caption, PICTURE_LIMITS.caption), width, height };
}

/** A picture's printed size in mm: as wide as the page allows, never taller than a page, never blown up
 *  past its own size at 150 dots an inch (so a small photo isn't stretched into a blur). */
export function pictureSize(width: number, height: number, maxW: number, maxH: number) {
  const natural = (px: number) => (px / 150) * 25.4;
  let w = Math.min(maxW, natural(width));
  let h = w * (height / width);
  if (h > maxH) { h = maxH; w = h * (width / height); }
  return { w, h };
}
