// Group H&S stage 7 (11 Dec 2026): CDM 2015 Construction Phase Plans, the plain rules (safe for the
// browser and the tests). One plan per venue on PSG's CPP template (as used for Curious Incident at
// Woking): part 1 the plan, 2 working together, 3 risk management, 4 sign-off. The producer is usually
// client, principal designer and principal contractor ("as client"); PSG's production managers carry out
// functions of the client.

export type WorkRow = { work: string; covers: string };
export type TeamRow = { role: string; who: string; cdm: string };
export type RiskItem = { key: string; kind: "health" | "safety"; trade: string; activity: string; risk: string; needTo: string[] };

export type CppData = {
  // Part 1: the plan
  jobName: string; client: string; getIn: string; getOut: string; location: string;
  clientContact: string; principalDesigner: string; principalContractor: string; productionManagers: string;
  consultant: string; compiledBy: string; work: WorkRow[]; schedule: string; venueNotes: string;
  // Part 2: working together
  team: TeamRow[]; otherTrades: string; trades: string; responsibility: string; welfare: string;
  keyRisks: string[]; zoneRules: string[]; f10: "yes" | "no" | "";
  // Part 3: risk management, ticked from the library or added for the show
  risks: RiskItem[];
};

export const KEY_RISKS = [
  "Vehicle movements", "Loading/unloading", "Manual handling", "Work at height", "Tallescope use", "EWP lift use",
  "Front edge of stage – fall from height", "Working with electricity", "Flying/rigging", "Stage engineering / automation",
  "Movement of scenery and live flying", "Rigging lighting and sound equipment",
];
export const DEFAULT_ZONE_RULES = [
  "Venue's standard of PPE to be observed at all times during the construction phase",
  "Hi-vis to be worn when unloading/loading on the public highway",
  "Hard hats where an overhead risk exists",
  "Unguarded level changes to be cordoned off",
  "Hot works notified; permit to work from the venue's technical manager",
  "Safe systems of work followed; all incidents and near misses reported",
];
export const DEFAULT_WORK: WorkRow[] = [
  { work: "Get-in and fit-up", covers: "Get-in, assembly and rigging of set, lighting, audio and video equipment." },
  { work: "Get-out", covers: "Get-out, disassembly and de-rigging of set, lighting, audio and video equipment." },
];
export const DEFAULT_TEAM: TeamRow[] = [
  { role: "Production managers", who: "", cdm: "Functions of client" },
  { role: "Set designer", who: "", cdm: "Designer" },
  { role: "Lighting designer", who: "", cdm: "Designer" },
  { role: "Sound designer", who: "", cdm: "Designer" },
  { role: "Production carpenter", who: "", cdm: "Construction coordinator" },
  { role: "Production sound engineer", who: "", cdm: "Construction coordinator" },
  { role: "Company manager", who: "", cdm: "Function of client" },
];
export const F10_RULE = "Only if it lasts longer than 30 working days with more than 20 people working at the same time, or more than 500 person days.";

// The risk library for part 3 (from PSG's CPP template). Tick the ones that apply; add others for the show.
export const RISK_LIBRARY: RiskItem[] = [
  { key: "manual-handling", kind: "health", trade: "Health", activity: "Lifting and carrying heavy or awkward materials and equipment", risk: "Manual handling injuries and repetitive strains such as back pain",
    needTo: ["Split loads; ask for help; use dollies, sack barrows and hoists", "Weights marked, or the number of people needed known before lifting"] },
  { key: "noise", kind: "health", trade: "Health", activity: "Using noisy tools, plant and equipment", risk: "Permanent hearing damage or tinnitus",
    needTo: ["Choose quieter tools and methods; keep noisy work short and away from others", "Wear hearing protection whenever using noisy tools"] },
  { key: "unloading", kind: "safety", trade: "Loading", activity: "Unloading vehicles for get-in on the public highway", risk: "Crush injuries, items dropping, slips on ramps, road traffic",
    needTo: ["Manual handling training and backstage handling briefing for all", "Correct number of people per item; one person calls team lifts", "Hi-vis, safety boots; signs, barriers and cones to keep traffic and public clear", "A banksman guides every vehicle movement", "Tail-lifts and ramps checked before use; wheels chocked or brakes on"] },
  { key: "height-ladders", kind: "safety", trade: "Work at height", activity: "Working at height: ladders, stepladders, Tallescope", risk: "Falls, overreaching, equipment toppling",
    needTo: ["Ladders for light, short work only; checked before use", "Ladders footed or tied; three points of contact kept", "Tallescope moved only when empty, with outriggers and a team, by trained people"] },
  { key: "flying-counterweight", kind: "safety", trade: "Flying / Rigging", activity: "Rigging over stage using the counterweight flying system", risk: "Falls, dropped objects, runaway sets",
    needTo: ["Only competent people operate counterweights; brake on when not in use", "Weights known before flying; moves called clearly; area below kept clear", "Arbors loaded after the set is on and unloaded before it comes off, never out of balance", "Rope locks checked before each session"] },
];

const s = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown, max = 40) => (Array.isArray(v) ? v.slice(0, max).map(x => s(x, 300).trim()).filter(Boolean) : []);

export function blankCpp(): CppData {
  return {
    jobName: "", client: "", getIn: "", getOut: "", location: "", clientContact: "", principalDesigner: "As client", principalContractor: "As client",
    productionManagers: "", consultant: "", compiledBy: "", work: DEFAULT_WORK.map(w => ({ ...w })), schedule: "See the production schedule (latest version in PSG Hub) for the fit-up sequence", venueNotes: "",
    team: DEFAULT_TEAM.map(t => ({ ...t })), otherTrades: "", trades: "", responsibility: "", welfare: "", keyRisks: [], zoneRules: [...DEFAULT_ZONE_RULES], f10: "", risks: [],
  };
}

/** The plan, tidied (from the page or the stored JSON); anything missing takes the template's default. */
export function readCpp(v: unknown): CppData {
  let o: Record<string, unknown> = {};
  if (typeof v === "string") { try { o = JSON.parse(v) ?? {}; } catch { o = {}; } } else if (v && typeof v === "object") o = v as Record<string, unknown>;
  const b = blankCpp();
  const str = (k: keyof CppData, max = 2000) => (typeof o[k] === "string" ? s(o[k], max) : (b[k] as string));
  return {
    jobName: str("jobName", 200), client: str("client", 200), getIn: str("getIn", 200), getOut: str("getOut", 200), location: str("location", 500),
    clientContact: str("clientContact", 500), principalDesigner: str("principalDesigner", 300), principalContractor: str("principalContractor", 300),
    productionManagers: str("productionManagers", 500), consultant: str("consultant", 300), compiledBy: str("compiledBy", 500),
    work: Array.isArray(o.work) ? o.work.slice(0, 20).map(w => ({ work: s(w?.work, 120), covers: s(w?.covers, 1000) })).filter(w => w.work || w.covers) : b.work,
    schedule: str("schedule", 1000), venueNotes: str("venueNotes"),
    team: Array.isArray(o.team) ? o.team.slice(0, 40).map(t => ({ role: s(t?.role, 120), who: s(t?.who, 300), cdm: s(t?.cdm, 120) })).filter(t => t.role || t.who) : b.team,
    otherTrades: str("otherTrades"), trades: str("trades"), responsibility: str("responsibility"), welfare: str("welfare"),
    keyRisks: Array.isArray(o.keyRisks) ? list(o.keyRisks) : b.keyRisks,
    zoneRules: Array.isArray(o.zoneRules) ? list(o.zoneRules) : b.zoneRules,
    f10: o.f10 === "yes" || o.f10 === "no" ? o.f10 : "",
    risks: Array.isArray(o.risks) ? o.risks.slice(0, 60).map((r, i) => ({
      key: s(r?.key, 60) || `own-${i + 1}`, kind: r?.kind === "health" ? "health" as const : "safety" as const, trade: s(r?.trade, 80), activity: s(r?.activity, 300), risk: s(r?.risk, 300), needTo: list(r?.needTo, 12),
    })).filter(r => r.activity) : b.risks,
  };
}

/** What stops the plan being signed for the client. */
export function cppProblems(d: CppData): string[] {
  const out: string[] = [];
  const need: [keyof CppData, string][] = [["jobName", "the job name"], ["client", "the client"], ["getIn", "the get-in and fit-up dates"], ["getOut", "the get-out date"], ["location", "the location"], ["compiledBy", "who compiled it"]];
  const missing = need.filter(([k]) => !(d[k] as string).trim()).map(([, l]) => l);
  if (missing.length) out.push(`Part 1: fill in ${missing.join(", ")}`);
  if (!d.work.length) out.push("Part 1: say what the job is");
  if (!d.team.some(t => t.who.trim())) out.push("Part 2: say who is working on the job");
  if (!d.welfare.trim()) out.push("Part 2: give the welfare arrangements");
  if (!d.keyRisks.length) out.push("Part 2: tick the key safety risks");
  if (!d.f10) out.push("Part 2: say whether HSE needs an F10");
  if (!d.risks.length) out.push("Part 3: tick the health and safety risks that apply");
  d.risks.forEach(r => { if (!r.risk.trim() || !r.needTo.length) out.push(`Part 3: "${r.activity}" needs its risk and what you need to do`); });
  return out;
}

export type CppSignoff = { clientAt: Date | string | null; reviewedAt: Date | string | null; counterAt: Date | string | null };
export type CppStatus = "draft" | "review" | "countersign" | "signed";
export function cppStatus(c: CppSignoff): CppStatus {
  if (!c.clientAt) return "draft";
  if (!c.reviewedAt) return "review";
  if (!c.counterAt) return "countersign";
  return "signed";
}
/** A copy for the next venue: everything but the venue's own details (location, dates, its notes). */
export function copyForVenue(d: CppData, venue: { location: string; getIn: string; getOut: string }): CppData {
  return { ...d, location: venue.location, getIn: venue.getIn, getOut: venue.getOut, venueNotes: "" };
}
