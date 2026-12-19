// Apps development (15 Dec 2026), the plain part: the four groups, the six stages, the 17 apps the area starts
// with (from the PSG app family summary and the build plan), the links between apps, and checking an edit.
// No database, no React: browser-safe and importable by the tests (relative imports only). docs/APPS_DEV.md
import { londonToday } from "./today.ts";
import { readAffects } from "./devIdeasCore.ts";

export const DEV_GROUPS = [
  { key: "shows", label: "Shows and audiences", blurb: "Selling tickets and looking after audiences and supporters" },
  { key: "events", label: "Events and on site", blurb: "Passes, volunteers, site maps, sign-in and traders at events and sites" },
  { key: "kit", label: "Kit and touring", blurb: "Kit checks, touring digs and rental software" },
  { key: "psg", label: "PSG products", blurb: "PSG's own platforms" },
] as const;
export type DevGroup = (typeof DEV_GROUPS)[number]["key"];
export const GROUP_KEYS = DEV_GROUPS.map(g => g.key) as DevGroup[];
export const groupLabel = (k: string) => DEV_GROUPS.find(g => g.key === k)?.label ?? k;

export const DEV_STAGES = [
  { key: "ideas", label: "Ideas", tone: "#AEB7E0", bg: "#2A3266" },
  { key: "planning", label: "Planning", tone: "#C9D2F0", bg: "#1A2466" },
  { key: "building", label: "Building", tone: "#000C3B", bg: "#C9D2F0" },
  { key: "launching", label: "Launching", tone: "#F2C46B", bg: "#2A2410" },
  { key: "live", label: "Live", tone: "#7FE0A8", bg: "#123B2C" },
  { key: "on_hold", label: "On hold", tone: "#AEB7E0", bg: "#2A3266" },
] as const;
export type DevStage = (typeof DEV_STAGES)[number]["key"];
export const STAGE_KEYS = DEV_STAGES.map(s => s.key) as DevStage[];
export const stageLabel = (k: string) => DEV_STAGES.find(s => s.key === k)?.label ?? k;
/** The stage after this one, for "Move to …" (none after Live; On hold goes back to Planning). */
export function nextStage(k: string): DevStage | null {
  if (k === "on_hold") return "planning";
  const i = STAGE_KEYS.indexOf(k as DevStage);
  return i >= 0 && i < STAGE_KEYS.indexOf("live") ? STAGE_KEYS[i + 1] : null;
}

/** An app as the pages see it. */
export type DevAppView = {
  id: number; key: string; name: string; group: DevGroup; stage: DevStage;
  tagline: string | null; whatItDoes: string | null; whoUses: string | null; money: string | null;
  company: string | null; domains: string[]; repo: string | null; testUrl: string | null; liveUrl: string | null;
  iconUrl: string | null; initials: string; colour: string | null; nextMilestone: string | null; target: string | null;
  feedKey: string | null; pinned: boolean; sortOrder: number; stageChangedAt: string | null; updatedAt: string;
  whiteboardUrl: string | null; roadmapMovedAt: string | null; // stage 2
  supportEmail: string | null; // stage 5
  hosting: string | null; payments: string | null; revenueSage: number | null; revenueSageMonth: string | null; // stage 6
};

/** Support addresses known when the apps were first added (stage 5); the rest are typed on each app's page. */
export const SUPPORT_EMAILS: Record<string, string> = { ticketnest: "support@ticketnest.uk" };
/** Stage 6: where the running apps are hosted and how they take money, where known (new databases). */
export const HOSTING: Record<string, string> = { "psg-hub": "Railway (EU West, Amsterdam)", "stage-door": "Railway (EU West, Amsterdam)", nightrun: "DigitalOcean App Platform", stagecycle: "DigitalOcean App Platform" };
export const PAYMENTS: Record<string, string> = { "x-over": "Square", "stage-door": "Square", stagecycle: "Square", nightrun: "Square" };

/** Initials for an app without an icon: "Ticketnest" → "TN" is given; otherwise first letters of up to two words. */
export function initialsFor(name: string, given?: string | null): string {
  const g = (given ?? "").trim();
  if (g) return g.slice(0, 3);
  const words = name.replace(/[^A-Za-z0-9 ]+/g, " ").trim().split(/\s+/).filter(w => !/^(the|of|and)$/i.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

// ── The apps the area starts with ─────────────────────────────────────────────────────────────────────────
// Stages agreed with Toby 15 Dec 2026 (the mock-up's; "Designed" apps start in Planning). Domains, repos and
// links only where known; everything is editable on the app's page.
export type DevAppSeed = Omit<Partial<DevAppView>, "domains" | "initials" | "whiteboardUrl" | "roadmapMovedAt" | "supportEmail"> & { key: string; name: string; group: DevGroup; stage: DevStage; domains?: string[]; initials?: string };
const PSG = "Production Solutions Group";
export const DEV_APPS_SEED: DevAppSeed[] = [
  // Shows and audiences
  { key: "ticketnest", name: "Ticketnest", group: "shows", stage: "launching", tagline: "Ticketing (was Doors)", target: "Jan 2027", iconUrl: "/app-icons/ticketnest.png", initials: "TN", colour: "#E8A33D", feedKey: "ticketnest",
    whatItDoes: "Ticketing for small shows: seating, pricing, door scanning and payouts", whoUses: "Organisers and audiences", money: "Booking fee per ticket", company: "Ticketnest Ltd (to be registered)", domains: ["ticketnest.uk"], pinned: true },
  { key: "stagestruck", name: "Stagestruck", group: "shows", stage: "launching", tagline: "Youth and amateur companies", target: "Jan 2027", iconUrl: "/app-icons/stagestruck.png", colour: "#1FA6A0",
    whatItDoes: "Runs youth and amateur theatre companies: rehearsals, cast, parents and fees", whoUses: "Companies and parents", money: "Subscription plus fees on payments", company: PSG,
    domains: ["stage-struck.app"], repo: "STAGE-STRUCK/APP", testUrl: "https://test.stage-struck.app", liveUrl: "https://www.stage-struck.app", feedKey: "stagestruck", pinned: true },
  { key: "the-foyer", name: "The Foyer", group: "shows", stage: "planning", tagline: "Interval orders from the seat", iconUrl: "/app-icons/the-foyer.png", colour: "#E3B04B",
    whatItDoes: "Audiences order interval drinks, programmes and merch from their seat", whoUses: "Venues, producers and audiences", money: "All-in fee: drinks 2.5% + 20p; programmes and merch 8% + 25p", company: PSG, domains: ["the-foyer.app"] },
  { key: "house-seats", name: "House Seats", group: "shows", stage: "planning", tagline: "Press nights and guest lists", iconUrl: "/app-icons/house-seats.png", colour: "#6A2C91",
    whatItDoes: "Press nights and guest lists: invites, seating plans and check-in", whoUses: "Producers and press teams", money: "Fee per event", company: PSG },
  { key: "friend-of-the-house", name: "Friend of the House", group: "shows", stage: "planning", tagline: "Seats, Friends, Gift Aid", iconUrl: "/app-icons/friend-of-the-house.png", colour: "#B0284A",
    whatItDoes: "Name-a-seat plaques, Friends memberships and donations with Gift Aid", whoUses: "Venues and supporters", money: "Small % of money raised; paid plan for bigger venues", company: PSG },
  // Events and on site
  { key: "the-laminate", name: "The Laminate", group: "events", stage: "planning", tagline: "Accreditation", iconUrl: "/app-icons/the-laminate.png", colour: "#F5A623",
    whatItDoes: "Accreditation: pass requests, zones, phone QR passes and gate check-in", whoUses: "Event and tour organisers, crew", money: "Published monthly plans, aiming under ~£45/month for small events", company: PSG },
  { key: "crew-tent", name: "Crew Tent", group: "events", stage: "planning", tagline: "Festival volunteers", iconUrl: "/app-icons/crew-tent.png", colour: "#F6C431",
    whatItDoes: "Volunteers: sign-up, rotas, shift swaps, check-in and meal tokens", whoUses: "Festivals and volunteers", money: "Fee per event by volunteer numbers; bundle with The Laminate", company: PSG },
  { key: "fieldguide", name: "Fieldguide", group: "events", stage: "planning", tagline: "Site maps and wayfinding", iconUrl: "/app-icons/fieldguide.png", colour: "#F26B21",
    whatItDoes: "Site map and wayfinding: stages, set times, accessible routes and live alerts", whoUses: "Festival audiences and organisers", money: "Fee per event by size; sponsored pins for traders", company: PSG },
  { key: "stage-door", name: "Stage Door", group: "events", stage: "live", tagline: "Site sign-in, PSG sites", iconUrl: "/app-icons/stage-door.png", colour: "#FFB020",
    whatItDoes: "Site sign-in by QR, fire roll call and visitor inductions", whoUses: "PSG sites first, then licensed to venues", money: "Licence per site", company: PSG,
    domains: ["stage-door.app"], repo: "TPD-PSG/STAGEDOOR", liveUrl: "https://www.stage-door.app", feedKey: "stage-door" },
  { key: "pitch-list", name: "Pitch List", group: "events", stage: "planning", tagline: "Festival traders", iconUrl: "/app-icons/pitch-list.png", colour: "#E0245E",
    whatItDoes: "Festival traders: applications, documents, pitch layout and pitch fees", whoUses: "Organisers, food and market traders", money: "Fee per trader or % of pitch fees", company: PSG },
  // Kit and touring
  { key: "show-ready", name: "Show Ready", group: "kit", stage: "on_hold", tagline: "Kit inspections", iconUrl: "/app-icons/show-ready.png", colour: "#FF6A13",
    whatItDoes: "Kit inspections: QR tags, PAT and LOLER schedules, lockouts and audit packs", whoUses: "PSG Rentals and TWS first, then others", money: "Monthly fee by number of items; book-an-inspector add-on", company: PSG },
  { key: "bed-and-boards", name: "Bed & Boards", group: "kit", stage: "planning", tagline: "Touring digs (working name)", iconUrl: "/app-icons/bed-and-boards.png", colour: "#C8602A",
    whatItDoes: "Touring digs: find, review and book digs near each venue", whoUses: "Touring cast and crew, landlords", money: "Booking commission from landlords; featured listings", company: PSG },
  { key: "prep-bay", name: "Prep Bay", group: "kit", stage: "planning", tagline: "Rental software, from Hub Rentals", iconUrl: "/app-icons/prep-bay.png", colour: "#2F6BFF",
    whatItDoes: "Rental software: stock, quotes, jobs, warehouse scanning and online booking", whoUses: "PSG Rentals first, then rental houses", money: "Flat monthly plan per company, not per user; small fee on online bookings", company: PSG },
  // PSG products
  { key: "psg-hub", name: "PSG Hub", group: "psg", stage: "live", tagline: "Internal · always building", iconUrl: "/psg-logo.png", colour: "#C9D2F0",
    whatItDoes: "PSG's own staff platform: productions, crew, rentals, finance, H&S and more", whoUses: "PSG and TWS staff, crew and freelancers", money: "Internal (not sold)", company: PSG,
    domains: ["hub.production-solutions.group"], repo: "TPD-PSG/psg-hub", liveUrl: "https://hub.production-solutions.group", pinned: true },
  { key: "x-over", name: "x-over", group: "psg", stage: "building", tagline: "Theatre management suite", iconUrl: "/app-icons/x-over.png", initials: "x", colour: "#E4572E",
    whatItDoes: "Theatre company management: company, schedules, money, deals and stage management", whoUses: "Producers, general managers and companies", money: "Subscription", company: PSG,
    domains: ["x-over.app"], repo: "X-OVER-app/x-over", liveUrl: "https://www.x-over.app", feedKey: "x-over" },
  { key: "stagecycle", name: "Stagecycle", group: "psg", stage: "launching", tagline: "Sustainability · Green Book demo", iconUrl: "/app-icons/stagecycle.png", initials: "SC", colour: "#7FD1A3",
    whatItDoes: "Theatre sustainability: Green Book reports and the set giveaway (Second Act)", whoUses: "Productions and venues", money: "Subscription per production or building", company: PSG,
    domains: ["stagecycle.app"], repo: "TPD-PSG/STAGECYCLE", liveUrl: "https://www.stagecycle.app", feedKey: "stagecycle" },
  { key: "nightrun", name: "Nightrun", group: "psg", stage: "building", tagline: "Trucking", iconUrl: "/app-icons/nightrun.png", initials: "NR", colour: "#FF8A3D",
    whatItDoes: "Trucking and haulage for touring shows: jobs, drivers, vehicles and billing", whoUses: "Haulage companies and their clients", money: "Subscription", company: PSG,
    domains: ["night-run.app"], repo: "NIGHT-RUN-app/night-run", liveUrl: "https://www.night-run.app", feedKey: "nightrun" },
];

/** Each app's old Whiteboard roadmap (stage 2): where there were two copies, the later one. */
export const WHITEBOARDS: Record<string, string> = {
  "ticketnest": "https://claude.ai/artifact/5XbjyErox5KBPvpAYZPRNk",
  "stagestruck": "https://claude.ai/artifact/CSapMZvc4qkZ5w3GMnxXte",
  "the-foyer": "https://claude.ai/artifact/Uxzo1AjGLD6oYsFGFqYkKk",
  "house-seats": "https://claude.ai/artifact/L7c9UzAMBRq6SMnjnZtjXs",
  "friend-of-the-house": "https://claude.ai/artifact/FMqtbEgYN8VLi6rNS4ZHKW",
  "the-laminate": "https://claude.ai/artifact/HUzKERdhJ9j6goG4WB8Ygw",
  "crew-tent": "https://claude.ai/artifact/E5gLQ3hMKK9Msy6HZizetE",
  "fieldguide": "https://claude.ai/artifact/KKaaJvJLRfqdVCSBFQHrSC",
  "stage-door": "https://claude.ai/artifact/Pzjffegy1UJ3chAjttuACS",
  "pitch-list": "https://claude.ai/artifact/XPPwuAexrqDRnTnv4Zosje",
  "show-ready": "https://claude.ai/artifact/YcRuHQhwGrRT5WnTL2p1Nr",
  "bed-and-boards": "https://claude.ai/artifact/5raVh32zexubCrVStWyG45",
  "prep-bay": "https://claude.ai/artifact/1L1L24dvr2RF28H9j4c85b",
  "psg-hub": "https://claude.ai/artifact/4gUu3C5TgeTjfnSYwC7tAe",
  "x-over": "https://claude.ai/artifact/Q2WPCxs8fcsXT8gfK5szug",
  "stagecycle": "https://claude.ai/artifact/NTXC1dQYAyx2p2da9RGJcL",
  "nightrun": "https://claude.ai/artifact/7ZvRwVwanRdPKZBUTzM9z4",
};

// ── How the apps connect (the build plan's "Links between apps") ──────────────────────────────────────────
export type DevLink = { from: string; to: string; note: string };
export const DEV_LINKS: DevLink[] = [
  { from: "ticketnest", to: "the-foyer", note: "ticket buyers order from their booking" },
  { from: "the-foyer", to: "friend-of-the-house", note: "orders lead to supporters" },
  { from: "the-laminate", to: "crew-tent", note: "passes for volunteers" },
  { from: "the-laminate", to: "pitch-list", note: "passes for traders" },
  { from: "the-laminate", to: "ticketnest", note: "passes for guest lists" },
  { from: "fieldguide", to: "pitch-list", note: "shows pitches on the site map" },
  { from: "fieldguide", to: "crew-tent", note: "shows volunteer posts on the site map" },
  { from: "prep-bay", to: "show-ready", note: "runs inspections through Show Ready" },
  { from: "prep-bay", to: "nightrun", note: "deliveries through Nightrun" },
  { from: "stage-door", to: "psg-hub", note: "feeds hours on site into crew profiles" },
];
/** The links touching one app, each from that app's side ("out" = it feeds the other one). */
export function linksFor(key: string): { other: string; note: string; dir: "out" | "in" }[] {
  return DEV_LINKS.flatMap((l): { other: string; note: string; dir: "out" | "in" }[] => l.from === key ? [{ other: l.to, note: l.note, dir: "out" }] : l.to === key ? [{ other: l.from, note: l.note, dir: "in" }] : []);
}

// ── Checking an edit ──────────────────────────────────────────────────────────────────────────────────────
const TEXT_FIELDS = ["name", "tagline", "whatItDoes", "whoUses", "money", "company", "repo", "nextMilestone", "target", "initials", "hosting", "payments"] as const;
const URL_FIELDS = ["testUrl", "liveUrl"] as const;
export const FIELD_LABEL: Record<string, string> = {
  name: "Name", tagline: "Short line", whatItDoes: "What it does", whoUses: "Who uses it", money: "Money", company: "Company",
  repo: "Repo", nextMilestone: "Next milestone", target: "Target", initials: "Initials", testUrl: "Test link", liveUrl: "Live link",
  domains: "Domains", stage: "Stage", group: "Group", pinned: "Pinned", iconUrl: "Icon", colour: "Colour", supportEmail: "Support email",
  hosting: "Hosting", payments: "Payments", revenueSage: "Revenue a month (Sage)", revenueSageMonth: "Sage month",
};
const clean = (v: unknown, max: number): string | null => {
  if (v == null) return null;
  const s = String(v).replace(/[\u0000-\u001f]+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
/** A web link the page can safely show: https only (http for localhost), no passwords in it. */
export function safeUrl(v: unknown): string | null {
  const s = clean(v, 300);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.username || u.password) return null;
    if (u.protocol === "https:" || (u.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return u.toString().replace(/\/$/, "");
  } catch { /* not a link */ }
  return null;
}
/** A domain name, lower case, no scheme or path ("https://www.X.app/" → "www.x.app"). */
export function cleanDomain(v: unknown): string | null {
  const s = clean(v, 120)?.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return s && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(s) ? s : null;
}
/** A GitHub "owner/name" (a full github.com link is cut down to that). */
export function cleanRepo(v: unknown): string | null {
  const s = clean(v, 200)?.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  return s && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s) ? s : null;
}

export type DevAppPatch = Partial<{
  name: string; tagline: string | null; whatItDoes: string | null; whoUses: string | null; money: string | null; company: string | null;
  repo: string | null; nextMilestone: string | null; target: string | null; initials: string | null; testUrl: string | null; liveUrl: string | null;
  domains: string; stage: DevStage; group: DevGroup; pinned: boolean; colour: string | null; supportEmail: string | null;
  hosting: string | null; payments: string | null; revenueSage: number | null; revenueSageMonth: string | null;
}>;
/** Turn what the browser sent into a safe change, or say what's wrong. Unknown fields are ignored. */
export function parseDevAppPatch(body: unknown): { patch: DevAppPatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: DevAppPatch = {};
  for (const f of TEXT_FIELDS) if (f in b) {
    const v = clean(b[f], f === "whatItDoes" || f === "money" || f === "whoUses" ? 600 : f === "initials" ? 3 : 160);
    if (f === "repo") { if (v && !cleanRepo(v)) return { error: "Repo should look like owner/name (from GitHub)" }; patch.repo = cleanRepo(v); continue; }
    if (f === "name") { if (!v) return { error: "An app needs a name" }; patch.name = v; continue; }
    (patch as Record<string, string | null>)[f] = v;
  }
  for (const f of URL_FIELDS) if (f in b) {
    if (clean(b[f], 300) && !safeUrl(b[f])) return { error: `${FIELD_LABEL[f]} must be a full https:// link` };
    patch[f] = safeUrl(b[f]);
  }
  if ("domains" in b) {
    const raw = Array.isArray(b.domains) ? b.domains : String(b.domains ?? "").split(/[\s,]+/);
    const list = raw.map(cleanDomain);
    if (raw.some((r, i) => clean(r, 120) && !list[i])) return { error: "A domain doesn't look right (e.g. ticketnest.uk)" };
    patch.domains = JSON.stringify([...new Set(list.filter(Boolean))].slice(0, 12));
  }
  if ("stage" in b) { if (!STAGE_KEYS.includes(b.stage as DevStage)) return { error: "Unknown stage" }; patch.stage = b.stage as DevStage; }
  if ("group" in b) { if (!GROUP_KEYS.includes(b.group as DevGroup)) return { error: "Unknown group" }; patch.group = b.group as DevGroup; }
  if ("pinned" in b) patch.pinned = b.pinned === true;
  if ("supportEmail" in b) {
    const e = clean(b.supportEmail, 160)?.toLowerCase() ?? null;
    if (e && !isEmail(e)) return { error: "Support email doesn't look like an email address" };
    patch.supportEmail = e;
  }
  if ("revenueSage" in b) {
    const raw = b.revenueSage == null ? "" : String(b.revenueSage).replace(/[£,\s]/g, "");
    const n = raw === "" ? null : Number(raw);
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > 1e7)) return { error: "Revenue a month is a sum of money" };
    patch.revenueSage = n === null ? null : Math.round(n * 100) / 100;
  }
  if ("revenueSageMonth" in b) {
    const m = clean(b.revenueSageMonth, 7);
    if (m && !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return { error: "Pick the month the Sage figure is for" };
    patch.revenueSageMonth = m;
  }
  if ("colour" in b) { const c = clean(b.colour, 7); if (c && !/^#[0-9a-fA-F]{6}$/.test(c)) return { error: "Colour should be like #1FA6A0" }; patch.colour = c; }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}

/** A plain line for the history from a change, e.g. "Stage: Planning → Building; Domains changed". */
export function describeChange(before: Record<string, unknown>, patch: DevAppPatch): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    const was = before[k];
    if ((was ?? null) === (v ?? null)) continue;
    if (k === "stage") parts.push(`Stage: ${stageLabel(String(was))} → ${stageLabel(String(v))}`);
    else if (k === "group") parts.push(`Group: ${groupLabel(String(was))} → ${groupLabel(String(v))}`);
    else if (k === "pinned") parts.push(v ? "Pinned" : "Unpinned");
    else if (k === "domains") parts.push(`Domains: ${(JSON.parse(String(v)) as string[]).join(", ") || "none"}`);
    else parts.push(`${FIELD_LABEL[k] ?? k}: ${v ?? "(cleared)"}`);
  }
  return parts.join("; ").slice(0, 1000);
}

/** The database row as the pages see it. */
export function toView(r: { id: number; key: string; name: string; group: string; stage: string; tagline: string | null; whatItDoes: string | null; whoUses: string | null; money: string | null; company: string | null; domains: string; repo: string | null; testUrl: string | null; liveUrl: string | null; iconUrl: string | null; initials: string | null; colour: string | null; nextMilestone: string | null; target: string | null; feedKey: string | null; pinned: boolean; sortOrder: number; stageChangedAt: Date | null; updatedAt: Date; whiteboardUrl?: string | null; roadmapMovedAt?: Date | null; supportEmail?: string | null; hosting?: string | null; payments?: string | null; revenueSage?: number | null; revenueSageMonth?: string | null }): DevAppView {
  let domains: string[] = [];
  try { const d = JSON.parse(r.domains); if (Array.isArray(d)) domains = d.filter(x => typeof x === "string"); } catch { /* keep none */ }
  return {
    ...r, group: (GROUP_KEYS.includes(r.group as DevGroup) ? r.group : "psg") as DevGroup, stage: (STAGE_KEYS.includes(r.stage as DevStage) ? r.stage : "ideas") as DevStage,
    domains, initials: initialsFor(r.name, r.initials), stageChangedAt: r.stageChangedAt?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString(),
    whiteboardUrl: r.whiteboardUrl ?? null, roadmapMovedAt: r.roadmapMovedAt?.toISOString() ?? null, supportEmail: r.supportEmail ?? null,
    hosting: r.hosting ?? null, payments: r.payments ?? null, revenueSage: r.revenueSage ?? null, revenueSageMonth: r.revenueSageMonth ?? null,
  };
}

// ── Stage 2: roadmaps ─────────────────────────────────────────────────────────────────────────────────────
export const ROAD_COLUMNS = [
  { key: "now", label: "Now", blurb: "Being worked on, or next to pick up" },
  { key: "next", label: "Next", blurb: "Agreed, after what's in Now" },
  { key: "later", label: "Later", blurb: "Wanted, not planned yet" },
  { key: "done", label: "Done", blurb: "Built" },
] as const;
export type RoadColumn = (typeof ROAD_COLUMNS)[number]["key"];
export const ROAD_KEYS = ROAD_COLUMNS.map(c => c.key) as RoadColumn[];
export const columnLabel = (k: string) => ROAD_COLUMNS.find(c => c.key === k)?.label ?? k;

export type RoadmapItemView = { id: number; appId: number; column: RoadColumn; title: string; note: string | null; label: string | null; sortOrder: number; source: string; updatedAt: string };
export function toRoadView(r: { id: number; appId: number; column: string; title: string; note: string | null; label: string | null; sortOrder: number; source: string; updatedAt: Date }): RoadmapItemView {
  return { ...r, column: (ROAD_KEYS.includes(r.column as RoadColumn) ? r.column : "later") as RoadColumn, updatedAt: r.updatedAt.toISOString() };
}

export type RoadmapPatch = Partial<{ column: RoadColumn; title: string; note: string | null; label: string | null }>;
/** A new or changed roadmap item from the browser (or later Claude), checked. `create` needs a title. */
export function parseRoadmapItem(body: unknown, create = false): { patch: RoadmapPatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: RoadmapPatch = {};
  if ("title" in b || create) { const t = clean(b.title, 120); if (!t) return { error: "An item needs a title" }; patch.title = t; }
  if ("note" in b) patch.note = clean(b.note, 600);
  if ("label" in b) patch.label = clean(b.label, 40);
  if ("column" in b || create) {
    const c = b.column ?? "later";
    if (!ROAD_KEYS.includes(c as RoadColumn)) return { error: "Column must be Now, Next, Later or Done" };
    patch.column = c as RoadColumn;
  }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}

/** A Whiteboard's items as written into content/app-roadmaps/<key>.json (checked; bad rows dropped). */
export type RoadmapImport = { app: string; whiteboard: string; items: { column: RoadColumn; title: string; note: string | null; label: string | null }[]; summary: string };
export function parseRoadmapImport(raw: unknown, key: string): RoadmapImport | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.app !== key || !Array.isArray(r.items)) return null;
  const items = r.items.flatMap(i => {
    const p = parseRoadmapItem(i, true);
    return "patch" in p ? [{ column: p.patch.column!, title: p.patch.title!, note: p.patch.note ?? null, label: p.patch.label ?? null }] : [];
  }).slice(0, 200);
  return { app: key, whiteboard: typeof r.whiteboard === "string" ? r.whiteboard : "", items, summary: clean(r.summary, 600) ?? "" };
}

// ── Stage 3: work and build briefs ─────────────────────────────────────────────────────────────────────────
export const WORK_STATUSES = [
  { key: "to_plan", label: "To plan" },
  { key: "ready", label: "Ready to build" },
  { key: "building", label: "Building" },
  { key: "testing", label: "Testing" },
  { key: "done", label: "Done" },
] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number]["key"];
export const WORK_KEYS = WORK_STATUSES.map(s => s.key) as WorkStatus[];
export const workLabel = (k: string) => WORK_STATUSES.find(s => s.key === k)?.label ?? k;
export const OPEN_WORK = (s: string) => s !== "done";

export type WorkItemView = {
  id: number; appId: number; roadmapItemId: number | null; roadmapTitle: string | null; title: string; status: WorkStatus; brief: string | null;
  stageNo: number | null; stageOf: number | null; plannedWeek: string | null; estimateWeeks: number | null; actualWeeks: number | null;
  startedAt: string | null; doneAt: string | null; note: string | null; sortOrder: number; source: string; updatedAt: string;
  affects: string[]; // stage 10: the other apps (keys) this work affects
};
type WorkRow = { id: number; appId: number; roadmapItemId: number | null; title: string; status: string; brief: string | null; stageNo: number | null; stageOf: number | null; plannedWeek: Date | null; estimateWeeks: number | null; actualWeeks: number | null; startedAt: Date | null; doneAt: Date | null; note: string | null; sortOrder: number; source: string; updatedAt: Date; roadmapItem?: { title: string } | null; affects?: string | null; app?: { key: string } | null };
export function toWorkView(r: WorkRow): WorkItemView {
  const { roadmapItem, affects, app, ...rest } = r;
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  return { ...rest, affects: readAffects(affects, app?.key), roadmapTitle: roadmapItem?.title ?? null, status: (WORK_KEYS.includes(r.status as WorkStatus) ? r.status : "to_plan") as WorkStatus,
    plannedWeek: iso(r.plannedWeek)?.slice(0, 10) ?? null, startedAt: iso(r.startedAt), doneAt: iso(r.doneAt), updatedAt: r.updatedAt.toISOString() };
}

/** The Monday of the week a date falls in, as YYYY-MM-DD (weeks run Monday to Sunday). */
export function mondayOf(d: Date | string): string {
  const x = typeof d === "string" ? new Date(`${d.slice(0, 10)}T12:00:00Z`) : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12));
  const back = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - back);
  return x.toISOString().slice(0, 10);
}
/** "Week of 15 Dec", or "This week" / "Next week" when it is. */
export function weekText(week: string | null, today: Date = new Date()): string {
  if (!week) return "";
  const thisWeek = mondayOf(today);
  const next = new Date(`${thisWeek}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 7);
  if (week === thisWeek) return "This week";
  if (week === next.toISOString().slice(0, 10)) return "Next week";
  const d = new Date(`${week}T12:00:00Z`);
  return `Week of ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
}
/** Weeks from started to done, to the nearest half week (at least half a week). */
export function weeksTaken(started: Date | string, done: Date | string): number {
  const days = (new Date(done).getTime() - new Date(started).getTime()) / 86_400_000;
  return Math.max(0.5, Math.round((days / 7) * 2) / 2);
}

export type WorkPatch = Partial<{ title: string; status: WorkStatus; brief: string | null; roadmapItemId: number | null; stageNo: number | null; stageOf: number | null; plannedWeek: Date | null; estimateWeeks: number | null; actualWeeks: number | null; note: string | null; affects: string }>;
const num = (v: unknown, max: number, whole = false): number | null | "bad" => {
  if (v === null || v === "" || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max || (whole && !Number.isInteger(n))) return "bad";
  return whole ? n : Math.round(n * 10) / 10;
};
/** A new or changed work item, checked. `create` needs a title. Briefs up to 60,000 characters. */
export function parseWorkItem(body: unknown, create = false): { patch: WorkPatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: WorkPatch = {};
  if ("title" in b || create) { const t = clean(b.title, 140); if (!t) return { error: "Work needs a title" }; patch.title = t; }
  if ("status" in b || create) {
    const st = b.status ?? "to_plan";
    if (!WORK_KEYS.includes(st as WorkStatus)) return { error: "Unknown work column" };
    patch.status = st as WorkStatus;
  }
  if ("brief" in b) {
    // Keep line breaks and indents (a brief is long text); only strip control characters other than tab/newline
    const raw = b.brief == null ? "" : String(b.brief).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]+/g, "").trim();
    if (raw.length > 60_000) return { error: "That brief is too long (60,000 characters at most)" };
    patch.brief = raw || null;
  }
  if ("note" in b) patch.note = clean(b.note, 160);
  // Stage 10: the other apps this work affects (keys; the server drops unknown ones and the work's own app)
  if ("affects" in b) {
    if (!Array.isArray(b.affects)) return { error: "Say which apps it affects" };
    patch.affects = JSON.stringify(readAffects(JSON.stringify(b.affects)));
  }
  if ("roadmapItemId" in b) {
    const v = b.roadmapItemId;
    if (v === null || v === "" || v === undefined) patch.roadmapItemId = null;
    else { const n = Number(v); if (!Number.isInteger(n) || n <= 0) return { error: "Unknown roadmap item" }; patch.roadmapItemId = n; }
  }
  for (const [f, max, whole] of [["stageNo", 99, true], ["stageOf", 99, true], ["estimateWeeks", 52, false], ["actualWeeks", 52, false]] as const) {
    if (!(f in b)) continue;
    const v = num(b[f], max, whole);
    if (v === "bad") return { error: f.startsWith("stage") ? "Stage should be a whole number" : "Weeks should be a number up to 52" };
    patch[f] = v;
  }
  if (patch.stageNo != null && patch.stageOf != null && patch.stageNo > patch.stageOf) return { error: "Stage can't be more than the number of stages" };
  if ("plannedWeek" in b) {
    const v = b.plannedWeek;
    if (v === null || v === "") patch.plannedWeek = null;
    else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10)))) patch.plannedWeek = new Date(`${mondayOf(v)}T00:00:00Z`);
    else return { error: "Planned week should be a date" };
  }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}

/** What "Copy for Claude Code" puts on the clipboard: where to work, what it is, then the brief. */
export function briefForClaude(app: Pick<DevAppView, "name" | "repo" | "testUrl" | "liveUrl">, w: Pick<WorkItemView, "title" | "brief" | "stageNo" | "stageOf" | "roadmapTitle" | "plannedWeek">, affects: { name: string; note: string | null }[] = []): string {
  const lines = [
    `# ${app.name}: ${w.title}${w.stageNo ? ` (stage ${w.stageNo}${w.stageOf ? ` of ${w.stageOf}` : ""})` : ""}`,
    "",
    `App: ${app.name}`,
    app.repo ? `Repo: https://github.com/${app.repo}` : null,
    app.testUrl ? `Test site: ${app.testUrl}` : null,
    app.liveUrl ? `Live site: ${app.liveUrl}` : null,
    w.roadmapTitle ? `Roadmap item: ${w.roadmapTitle}` : null,
    w.plannedWeek ? `Planned: ${weekText(w.plannedWeek)}` : null,
    affects.length ? `Also affects: ${affects.map(a => (a.note ? `${a.name} (${a.note})` : a.name)).join("; ")}. Keep what they rely on working.` : null,
    "",
    w.brief?.trim() || "(No brief written yet: write it with Claude in chat, then paste it into this work item.)",
  ];
  return lines.filter(l => l !== null).join("\n");
}


// ── Stage 4: dev schedule and Hub notices ──────────────────────────────────────────────────────────────────
export const BLOCK_KINDS = [{ key: "planned", label: "Planned" }, { key: "pencilled", label: "Pencilled" }] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number]["key"];
export type BlockView = { id: number; appId: number; appKey: string; weekStart: string; kind: BlockKind; note: string | null; workItemId: number | null; workTitle: string | null; source: string };
export type ClosedWeekView = { weekStart: string; reason: string | null };
export type NoticeView = { id: number; title: string; reason: string | null; emergencies: string[]; startsOn: string; endsOn: string; freeze: boolean; postTeams: boolean; teamsPostedAt: string | null; cancelledAt: string | null };

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
/** Add days to a YYYY-MM-DD date. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
/** `count` Mondays starting with the week `from` falls in. */
export const weeksFrom = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(mondayOf(from), i * 7));
/** "15 Dec" (or "15 Dec 2027" when `year`). */
export function dayText(day: string, year = false): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
}
/** "4–17 Jan", "29 Dec – 9 Jan", one day as "4 Jan". */
export function rangeText(a: string, b: string): string {
  if (a === b) return dayText(a);
  const [da, db] = [new Date(`${a}T12:00:00Z`), new Date(`${b}T12:00:00Z`)];
  return da.getUTCMonth() === db.getUTCMonth() && da.getUTCFullYear() === db.getUTCFullYear() ? `${da.getUTCDate()}–${dayText(b)}` : `${dayText(a)} – ${dayText(b)}`;
}

/** A schedule block, checked. Week can be any day: it's stored as its Monday. */
export function parseBlock(body: unknown): { patch: { weekStart?: string; kind?: BlockKind; note?: string | null; workItemId?: number | null } } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: { weekStart?: string; kind?: BlockKind; note?: string | null; workItemId?: number | null } = {};
  if ("weekStart" in b) { if (!isDay(b.weekStart)) return { error: "Week should be a date" }; patch.weekStart = mondayOf(b.weekStart); }
  if ("kind" in b) { if (!BLOCK_KINDS.some(k => k.key === b.kind)) return { error: "A block is planned or pencilled" }; patch.kind = b.kind as BlockKind; }
  if ("note" in b) patch.note = clean(b.note, 120);
  if ("workItemId" in b) {
    const v = b.workItemId;
    if (v === null || v === "" || v === undefined) patch.workItemId = null;
    else { const n = Number(v); if (!Number.isInteger(n) || n <= 0) return { error: "Unknown work item" }; patch.workItemId = n; }
  }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}

export const DEFAULT_EMERGENCIES = ["Can't log in", "Money or pay wrong", "Data lost", "Safety"];
export type NoticePatch = Partial<{ title: string; reason: string | null; emergencies: string | null; startsOn: string; endsOn: string; freeze: boolean; postTeams: boolean }>;
/** A Hub notice, checked: a title, start and end dates (end not before start, at most a year long). */
export function parseNotice(body: unknown, create = false): { patch: NoticePatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: NoticePatch = {};
  if ("title" in b || create) { const t = clean(b.title, 120); if (!t) return { error: "The notice needs a title" }; patch.title = t; }
  if ("reason" in b) patch.reason = clean(b.reason, 600);
  if ("emergencies" in b) {
    const raw = Array.isArray(b.emergencies) ? b.emergencies.map(String) : String(b.emergencies ?? "").split("\n");
    const list = raw.map(x => x.replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean).slice(0, 12);
    patch.emergencies = list.length ? list.join("\n") : null;
  }
  for (const f of ["startsOn", "endsOn"] as const) {
    if (!(f in b) && !create) continue;
    if (!isDay(b[f])) return { error: f === "startsOn" ? "Give the date the notice starts" : "Give the date the notice ends" };
    patch[f] = b[f] as string;
  }
  for (const f of ["freeze", "postTeams"] as const) if (f in b) patch[f] = b[f] === true || b[f] === "true" || b[f] === "on";
  if (patch.startsOn && patch.endsOn) {
    if (patch.endsOn < patch.startsOn) return { error: "The notice can't end before it starts" };
    if (patch.endsOn > addDays(patch.startsOn, 366)) return { error: "A notice can run for a year at most" };
  }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}
type NoticeRow = { id: number; title: string; reason: string | null; emergencies: string | null; startsOn: string; endsOn: string; freeze: boolean; postTeams: boolean; teamsPostedAt: Date | null; cancelledAt: Date | null };
export const toNoticeView = (n: NoticeRow): NoticeView => ({
  ...n, emergencies: n.emergencies ? n.emergencies.split("\n").filter(Boolean) : [], teamsPostedAt: n.teamsPostedAt?.toISOString() ?? null, cancelledAt: n.cancelledAt?.toISOString() ?? null,
});
/** Is the notice showing on this (London) day? */
export const noticeShowing = (n: Pick<NoticeView, "startsOn" | "endsOn" | "cancelledAt">, today: string = londonToday()) => !n.cancelledAt && n.startsOn <= today && today <= n.endsOn;
export function noticeState(n: Pick<NoticeView, "startsOn" | "endsOn" | "cancelledAt">, today: string = londonToday()): "cancelled" | "scheduled" | "showing" | "ended" {
  if (n.cancelledAt) return "cancelled";
  return today < n.startsOn ? "scheduled" : today > n.endsOn ? "ended" : "showing";
}
/** Does a notice (a freeze) touch the week starting on this Monday? */
export const noticeInWeek = (n: Pick<NoticeView, "startsOn" | "endsOn" | "cancelledAt" | "freeze">, monday: string) => n.freeze && !n.cancelledAt && n.startsOn <= addDays(monday, 6) && n.endsOn >= monday;
/** The pages that carry the notice band: every kind of Hub Home, and the help pages (where problems are reported). */
export function noticePage(path: string): boolean {
  return path === "/" || /^\/(help|helpdesk|my-builds|my-hires|my-storage|designer)(\/|$)/.test(path) || /^\/spaces\/[^/]+(\/my-work)?\/?$/.test(path);
}
/** The Teams post: one short message with the dates and what still counts. */
export function noticeTeamsText(n: Pick<NoticeView, "title" | "reason" | "emergencies" | "startsOn" | "endsOn">): { title: string; body: string } {
  const bits = [`${rangeText(n.startsOn, n.endsOn)}.`, n.reason, n.emergencies.length ? `Still an emergency: ${n.emergencies.join(", ").toLowerCase()}. Report it through the Help Desk.` : null];
  return { title: n.title, body: bits.filter(Boolean).join(" ") };
}


// ── Stage 5: bugs, feedback, support and releases ──────────────────────────────────────────────────────────
export const isEmail = (v: string) => /^[^\s@<>(),;:"]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(v);
export const REPORT_KINDS = [{ key: "bug", label: "Bug" }, { key: "feedback", label: "Feedback or idea" }, { key: "support", label: "Support" }] as const;
export type ReportKind = (typeof REPORT_KINDS)[number]["key"];
export const REPORT_STATUSES = [{ key: "new", label: "New" }, { key: "open", label: "Open" }, { key: "fixed", label: "Fixed" }, { key: "closed", label: "Closed" }] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number]["key"];
export const reportKindLabel = (k: string) => REPORT_KINDS.find(x => x.key === k)?.label ?? k;
export const reportStatusLabel = (k: string) => REPORT_STATUSES.find(x => x.key === k)?.label ?? k;
export const reportOpen = (s: string) => s === "new" || s === "open";

export type ReportView = {
  id: number; appId: number | null; appKey: string | null; appName: string | null; kind: ReportKind; status: ReportStatus; urgent: boolean; title: string; body: string | null;
  fromName: string | null; fromEmail: string | null; source: string; pageUrl: string | null; roadmapItemId: number | null; roadmapTitle: string | null;
  releaseId: number | null; releaseVersion: string | null; note: string | null; resolvedAt: string | null; createdAt: string;
};
export type ReleaseView = { id: number; appId: number; version: string; releasedOn: string; notes: string[]; releaseNoteId: number | null; fixes: { id: number; title: string }[] };

export type ReportPatch = Partial<{ appId: number | null; kind: ReportKind; status: ReportStatus; urgent: boolean; title: string; body: string | null; fromName: string | null; fromEmail: string | null; note: string | null; releaseId: number | null; pageUrl: string | null }>;
const longText = (v: unknown, max: number) => {
  if (v == null) return null;
  const t = String(v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]+/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return t ? t.slice(0, max) : null;
};
/** A report added or changed in the Hub (or pasted in), checked. */
export function parseReport(body: unknown, create = false): { patch: ReportPatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: ReportPatch = {};
  if ("title" in b || create) { const t = clean(b.title, 160); if (!t) return { error: "Give it a short title" }; patch.title = t; }
  if ("body" in b) patch.body = longText(b.body, 20_000);
  if ("kind" in b) { if (!REPORT_KINDS.some(k => k.key === b.kind)) return { error: "Unknown kind" }; patch.kind = b.kind as ReportKind; }
  if ("status" in b) { if (!REPORT_STATUSES.some(k => k.key === b.status)) return { error: "Unknown status" }; patch.status = b.status as ReportStatus; }
  if ("urgent" in b) patch.urgent = b.urgent === true;
  if ("fromName" in b) patch.fromName = clean(b.fromName, 120);
  if ("fromEmail" in b) { const e = clean(b.fromEmail, 160)?.toLowerCase() ?? null; if (e && !isEmail(e)) return { error: "That email address doesn't look right" }; patch.fromEmail = e; }
  if ("note" in b) patch.note = longText(b.note, 2000);
  if ("pageUrl" in b) patch.pageUrl = safeUrl(b.pageUrl);
  for (const f of ["appId", "releaseId"] as const) if (f in b) {
    const v = b[f];
    if (v === null || v === "" || v === undefined) patch[f] = null;
    else { const n = Number(v); if (!Number.isInteger(n) || n <= 0) return { error: f === "appId" ? "Unknown app" : "Unknown release" }; patch[f] = n; }
  }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}

/** What someone sends from an app's public report form. Kinds they can pick: a problem (bug) or an idea (feedback).
 *  The hidden "website" box must stay empty (robots fill it in). */
export function parsePublicReport(body: unknown): { report: { kind: ReportKind; title: string; body: string; fromName: string | null; fromEmail: string | null; pageUrl: string | null; urgent: boolean } } | { error: string } | { robot: true } {
  if (!body || typeof body !== "object") return { error: "Please fill in the form" };
  const b = body as Record<string, unknown>;
  if (clean(b.website, 200)) return { robot: true };
  const kind: ReportKind = b.kind === "idea" || b.kind === "feedback" ? "feedback" : "bug";
  const text = longText(b.body, 5000);
  if (!text || text.length < 5) return { error: kind === "bug" ? "Please say what went wrong" : "Please tell us your idea" };
  const email = clean(b.email, 160)?.toLowerCase() ?? null;
  if (email && !isEmail(email)) return { error: "That email address doesn't look right" };
  const firstLine = text.split("\n")[0];
  const title = clean(b.title, 160) ?? (firstLine.length > 90 ? `${firstLine.slice(0, 87).trimEnd()}…` : firstLine);
  return { report: { kind, title, body: text, fromName: clean(b.name, 120), fromEmail: email, pageUrl: safeUrl(b.page), urgent: kind === "bug" && b.urgent === true } };
}

/** "Name <a@b.c>" or "a@b.c" → its parts. */
export function parseAddress(v: string): { name: string | null; email: string | null } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(v);
  const email = (m ? m[2] : v).trim().toLowerCase();
  return { name: m?.[1]?.trim() || null, email: isEmail(email) ? email : null };
}
/** An email pasted in by hand: headers (From:, Subject:, To:) at the top if they were copied too, then the message.
 *  The subject becomes the title (else the message's first line). */
export function parsePastedEmail(raw: unknown): { title: string; body: string; fromName: string | null; fromEmail: string | null; to: string[] } | { error: string } {
  const text = longText(raw, 20_000);
  if (!text) return { error: "Paste the email in first" };
  const lines = text.split("\n");
  let i = 0; const head: Record<string, string> = {};
  for (; i < Math.min(lines.length, 12); i++) {
    const m = /^(from|to|cc|subject|sent|date):\s*(.*)$/i.exec(lines[i]);
    if (!m) break;
    head[m[1].toLowerCase()] = m[2].trim();
  }
  const body = lines.slice(i).join("\n").trim() || text;
  const from = head.from ? parseAddress(head.from) : { name: null, email: null };
  const to = [head.to, head.cc].filter(Boolean).join(",").split(/[,;]/).map(x => parseAddress(x).email).filter((x): x is string => !!x);
  const first = body.split("\n").find(l => l.trim())?.trim() ?? "Support email";
  const title = clean(head.subject?.replace(/^(re|fw|fwd):\s*/i, ""), 160) ?? (first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first);
  return { title, body, fromName: from.name, fromEmail: from.email, to };
}

/** Which app an email is for: one of its addresses (To, Cc, or written in the forwarded text) is an app's support
 *  email; else one is at one of the app's domains. null = "To sort". */
export function matchApp<A extends { id: number; supportEmail: string | null; domains: string[] }>(apps: A[], addresses: string[], text = ""): A | null {
  const all = [...addresses.map(a => a.toLowerCase()), ...(text.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) ?? [])];
  const bySupport = apps.find(a => a.supportEmail && all.includes(a.supportEmail.toLowerCase()));
  if (bySupport) return bySupport;
  const domains = all.map(a => a.split("@")[1]).filter(Boolean);
  return apps.find(a => a.domains.some(d => domains.includes(d.toLowerCase().replace(/^www\./, "")))) ?? null;
}

export type ReleasePatch = Partial<{ version: string; releasedOn: string; notes: string }>;
/** A release: version, date, and what changed (one per line). */
export function parseRelease(body: unknown, create = false): { patch: ReleasePatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: ReleasePatch = {};
  if ("version" in b || create) { const v = clean(b.version, 30); if (!v) return { error: "Give the release a version, e.g. v0.5" }; patch.version = v; }
  if ("releasedOn" in b || create) {
    const d = b.releasedOn;
    if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) return { error: "Give the date it went out" };
    patch.releasedOn = d;
  }
  if ("notes" in b || create) {
    const list = String(b.notes ?? "").split("\n").map(l => l.replace(/^\s*[-*•]\s*/, "").replace(/\s+/g, " ").trim().slice(0, 300)).filter(Boolean).slice(0, 40);
    if (!list.length) return { error: "Say what changed" };
    patch.notes = list.join("\n");
  }
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}
/** The What's new note a PSG Hub release posts. */
export function releaseWhatsNew(app: { name: string }, r: { version: string; notes: string[] }): { title: string; summary: string } {
  return { title: `${app.name} ${r.version}`.slice(0, 120), summary: r.notes.map(n => (/[.!?]$/.test(n) ? n : `${n}.`)).join(" ").slice(0, 1200) };
}

// ── Stage 6: launch and money ──────────────────────────────────────────────────────────────────────────────
/** The standard launch checklist every app starts with (edit, add or remove on the app's page). */
export const LAUNCH_CHECKLIST: string[] = [
  "Domain bought and pointing at the live site",
  "Secure address (https) working on every domain",
  "Privacy policy and terms published (with version and date)",
  "Payments taking real money: a test purchase made and refunded",
  "Support email set up and reaching the Hub",
  "Report a problem link in the app",
  "Backups switched on and a restore tried",
  "Uptime check set up",
  "Sign-up, sign-in and password reset tried on a phone",
  "App Store and Google Play listings (if it's a phone app)",
  "Cookie banner and analytics",
  "Launch announcement ready with Marketing",
];

export type LaunchItemView = { id: number; title: string; note: string | null; done: boolean; doneAt: string | null; doneBy: string | null; sortOrder: number };
export type LaunchPatch = Partial<{ title: string; note: string | null; done: boolean }>;
export function parseLaunchItem(body: unknown, creating = false): { patch: LaunchPatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const patch: LaunchPatch = {};
  if ("title" in b || creating) { const t = clean(b.title, 200); if (!t) return { error: "Say what needs doing" }; patch.title = t; }
  if ("note" in b) patch.note = clean(b.note, 600);
  if ("done" in b) patch.done = b.done === true;
  return Object.keys(patch).length ? { patch } : { error: "Nothing to save" };
}
export const launchProgress = (items: { done: boolean }[]) => ({ done: items.filter(i => i.done).length, total: items.length });

/** One subscription's line on an app: its monthly cost (yearly ÷ 12), this app's share, and what that comes to.
 *  No share set = split equally across the apps it's linked to. A cancelled subscription counts nothing. */
export type CostLineView = { linkId: number; softwareId: number; name: string; vendor: string | null; status: string; period: string; cost: number | null; monthly: number | null; sharePct: number; shareSet: boolean; linkedApps: number; appMonthly: number | null };
export function costLine(link: { id: number; softwareId: number; sharePct: number | null }, sw: { name: string; vendor: string | null; status: string; period: string; cost: number | null }, linkedApps: number): CostLineView {
  const monthly = sw.cost == null ? null : sw.period === "year" ? sw.cost / 12 : sw.cost;
  const sharePct = link.sharePct ?? Math.round((100 / Math.max(1, linkedApps)) * 100) / 100;
  const appMonthly = monthly == null || sw.status === "cancelled" ? null : Math.round(monthly * (sharePct / 100) * 100) / 100;
  return { linkId: link.id, softwareId: link.softwareId, name: sw.name, vendor: sw.vendor, status: sw.status, period: sw.period, cost: sw.cost, monthly: monthly == null ? null : Math.round(monthly * 100) / 100, sharePct, shareSet: link.sharePct != null, linkedApps, appMonthly };
}
export const costTotal = (lines: CostLineView[]) => Math.round(lines.reduce((t, l) => t + (l.appMonthly ?? 0), 0) * 100) / 100;
/** Lines with no cost typed in yet (so the total is short). */
export const costsMissing = (lines: CostLineView[]) => lines.filter(l => l.status !== "cancelled" && l.cost == null).length;

export function parseShare(v: unknown): { sharePct: number | null } | { error: string } {
  if (v == null || v === "") return { sharePct: null };
  const n = Number(String(v).replace(/[%\s]/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 100) return { error: "A share is between 1 and 100%" };
  return { sharePct: Math.round(n * 100) / 100 };
}

export const pounds = (n: number | null | undefined) => n == null ? "—" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

export type DomainView = { id: number | null; name: string; registrar: string | null; renewsOn: string | null; autoRenew: boolean; note: string | null };
export type DomainPatch = { name: string; registrar: string | null; renewsOn: string | null; autoRenew: boolean; note: string | null };
export function parseDomain(body: unknown): { patch: DomainPatch } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Nothing to save" };
  const b = body as Record<string, unknown>;
  const name = cleanDomain(b.name);
  if (!name) return { error: "A domain looks like ticketnest.uk" };
  const renewsOn = clean(b.renewsOn, 10);
  if (renewsOn && (!/^\d{4}-\d{2}-\d{2}$/.test(renewsOn) || Number.isNaN(Date.parse(renewsOn)))) return { error: "Pick the renewal date" };
  return { patch: { name, registrar: clean(b.registrar, 80), renewsOn, autoRenew: b.autoRenew !== false, note: clean(b.note, 400) } };
}
/** The app's domains: every name on the app (stage 1's list) with its renewal details where they've been added. */
export function mergeDomains(names: string[], rows: DomainView[]): DomainView[] {
  const by = new Map(rows.map(r => [r.name, r]));
  const list = names.map(n => by.get(n) ?? { id: null, name: n, registrar: null, renewsOn: null, autoRenew: true, note: null });
  for (const r of rows) if (!names.includes(r.name)) list.push(r);
  return list;
}

export type AppRevenueView =
  | { source: "feed"; recurring: number | null; months: { month: string; paid: number; billed: number }[]; note: string | null }
  | { source: "feed-off"; reason: string }
  | { source: "sage"; monthly: number; month: string | null }
  | { source: "none" };
/** Revenue a month for the sums: the app's recurring figure, or the Sage one. */
export const revenueMonthly = (r: AppRevenueView) => (r.source === "feed" ? r.recurring : r.source === "sage" ? r.monthly : null);

// ── Numbers and dev recharge (stage 7, 15 Dec 2026) ─────────────────────────────────────────────────────────
// An app's numbers each month (typed in; apps with a live feed show theirs too), the weeks spent on it from the
// dev schedule, and its build weeks charged to the company that owns it through Inter-company charges.

export type NumberRowView = { month: string; signups: number | null; activeUsers: number | null; paying: number | null; cancellations: number | null; revenue: number | null; note: string | null };
export const NUMBER_FIELDS = [
  { key: "signups", label: "Sign-ups" }, { key: "activeUsers", label: "Active users" }, { key: "paying", label: "Paying customers" }, { key: "cancellations", label: "Cancellations" },
] as const;
type CountKey = (typeof NUMBER_FIELDS)[number]["key"];

/** A month's numbers from the page. Counts are whole numbers, 0 or more; revenue is £ before VAT; empty = not known. */
export function parseNumbers(b: unknown, thisMonth: string): { patch: NumberRowView } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const month = typeof o.month === "string" ? o.month.trim() : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { error: "Pick the month" };
  if (month > thisMonth) return { error: "Numbers are for this month or earlier" };
  const patch: NumberRowView = { month, signups: null, activeUsers: null, paying: null, cancellations: null, revenue: null, note: null };
  for (const f of NUMBER_FIELDS) {
    const v = o[f.key];
    if (v == null || v === "") continue;
    const n = Number(String(v).replace(/[,\s]/g, ""));
    if (!Number.isInteger(n) || n < 0 || n > 100_000_000) return { error: `${f.label} must be a whole number, 0 or more` };
    patch[f.key as CountKey] = n;
  }
  if (o.revenue != null && o.revenue !== "") {
    const n = Number(String(o.revenue).replace(/[£,\s]/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return { error: "Revenue must be an amount in pounds, 0 or more" };
    patch.revenue = Math.round(n * 100) / 100;
  }
  if (typeof o.note === "string" && o.note.trim()) patch.note = o.note.trim().slice(0, 300);
  return { patch };
}

/** "2026-12" back `back` months and on `ahead` months, oldest first. */
export function monthsAround(month: string, back: number, ahead: number): string[] {
  const [y, m] = month.split("-").map(Number);
  const out: string[] = [];
  for (let i = -back; i <= ahead; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export type WeeksMonth = { month: string; planned: number; pencilled: number };
export type WeeksView = { months: WeeksMonth[]; toDate: number; ahead: number; pencilled: number; first: string | null };
/** Weeks spent on an app from its dev schedule blocks: planned (solid) weeks up to this week, planned weeks still to
 *  come, pencilled weeks ahead, and a count per month. A week belongs to the month its Monday is in. */
export function weeksSpent(blocks: { weekStart: string; kind: string }[], thisMonday: string, months: string[]): WeeksView {
  const planned = blocks.filter(b => b.kind === "planned");
  return {
    months: months.map(m => ({ month: m, planned: planned.filter(b => b.weekStart.startsWith(m + "-")).length, pencilled: blocks.filter(b => b.kind === "pencilled" && b.weekStart.startsWith(m + "-")).length })),
    toDate: planned.filter(b => b.weekStart <= thisMonday).length,
    ahead: planned.filter(b => b.weekStart > thisMonday).length,
    pencilled: blocks.filter(b => b.kind === "pencilled" && b.weekStart > thisMonday).length,
    first: planned.map(b => b.weekStart).sort()[0] ?? null,
  };
}

export type RechargeView = { ruleId: number; name: string; partner: "TWS" | "TKN"; company: string; rate: number | null; vatRate: number; month: string; weeks: number; net: number | null };
/** What a month's build weeks come to under a dev rule: weeks × the weekly rate (none without a rate). */
export const rechargeNet = (weeks: number, rate: number | null) => (rate == null ? null : Math.round(weeks * rate * 100) / 100);

export type LiveNumbers = { ok: true; paying: number; trial: number; total: number; newThisMonth: number; counts: { label: string; value: number }[]; onSite: number | null } | { ok: false; reason: string };
/** The feed count that's people on site right now (Stage Door), shown in its own section rather than with the other counts. */
export const ON_SITE_KEY = "signedIn";
/** What an app's live customer numbers mean, where it isn't paying customers and trials (Ticketnest: organisers). */
export const CUSTOMER_WORDS: Record<string, { paying: string; trial: string; total: string; newThisMonth: string }> = {
  ticketnest: { paying: "Organisers approved", trial: "Waiting for checks", total: "Organiser accounts", newThisMonth: "New organisers this month" },
};
export const customerWords = (key: string) => CUSTOMER_WORDS[key] ?? { paying: "Paying", trial: "On trial", total: "Customers", newThisMonth: "New this month" };
export type NumbersView = { thisMonth: string; rows: NumberRowView[]; live: LiveNumbers | null; weeks: WeeksView; recharge: RechargeView[]; mailingList?: MailingListNumbers | null };
/** PSG mailing list stage 2 (19 Dec 2026): people on the PSG list with this app ticked. */
export type MailingListNumbers = { brand: string; onList: number; joined30: number };

/** "2026-12" → "Dec 2026". */
export const monthShort = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
