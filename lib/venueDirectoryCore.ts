// The shared venue directory (6 Dec 2026): one venue record for the Hub, x-over, Night Run and Stagecycle.
// Field list agreed with Toby in docs/VENUE_DIRECTORY_FIELDS.md. Pure: the API, the Venues page and tests share it.
// The API takes and gives sizes in millimetres and weights in kilograms; the page shows metres and tonnes.

export type FieldKind = "text" | "long" | "mm" | "int" | "kg" | "bool" | "date" | { choice: [string, string][] };
export type Field = { key: string; label: string; kind: FieldKind; hint?: string; /** kg field typed and shown in kg, not tonnes */ inKg?: boolean };
export type SectionKey = "details" | "getin" | "stage" | "rigging" | "backstage" | "safety" | "green";
export type Section = { key: SectionKey; title: string; table: "venue" | "dropOff" | "detail"; fields: Field[] };

export const DOCK_TYPES: [string, string][] = [["level", "Level dock"], ["tail_lift", "Tail lift needed"], ["street", "Street level"], ["ramp", "Ramp"]];
export const STAGE_LEVELS: [string, string][] = [["level", "Level with the dock"], ["up", "Up from the dock"], ["down", "Down from the dock"]];
export const STAGE_TYPES: [string, string][] = [["proscenium", "Proscenium"], ["thrust", "Thrust"], ["in_the_round", "In the round"], ["flat_floor", "Flat floor"], ["other", "Other"]];
export const FLYING_SYSTEMS: [string, string][] = [["counterweight", "Counterweight"], ["motors", "Motors"], ["hemp", "Hemp"], ["mixed", "Mixed"], ["none", "No flying"]];
export const ROOM_SIDES: [string, string][] = [["stage_left", "Stage left"], ["stage_right", "Stage right"], ["centre", "Centre"], ["other", "Other"]];
// What a venue file is (8 Dec 2026: widened from the kinds of file in the SharePoint venue library)
export const DOC_KINDS: [string, string][] = [
  ["tech_spec", "Tech spec"], ["ground_plan", "Ground plan"], ["section", "Section"], ["load_ratings", "Load ratings"],
  ["flying", "Hanging plot / flying"], ["lighting", "Lighting"], ["sound", "Sound"], ["foh_plan", "Front of house / seating plan"],
  ["dressing_rooms", "Dressing rooms"], ["get_in_photo", "Get-in photo"], ["safety", "Venue safety rules"], ["forms", "Forms to fill in"],
  ["welcome_pack", "Welcome pack"], ["contacts", "Staff contacts"], ["parking", "Parking and maps"], ["crew_rates", "Crew rates / house agreement"],
  ["other", "Other"],
];
// Supplier places (Toby, 6 Dec 2026): workshops, warehouses and suppliers' yards share the directory so Night Run can
// collect from and deliver to them. They have get-in, safety and green details but no stage, rigging or dressing rooms,
// and only Night Run sees them (x-over and Stagecycle get performance venues only).
/** The Documents tab in sections (Toby, 8 Dec 2026): tech spec first, then ground plans and sections, then the
 * rest, grouped by type in DOC_KINDS order. Empty sections are left out. */
export const DOC_GROUPS: { title: string; kinds: string[] | null }[] = [
  { title: "Tech spec", kinds: ["tech_spec"] },
  { title: "Ground plans and sections", kinds: ["ground_plan", "section"] },
  { title: "Other documents", kinds: null },
];
export function groupDocs<D extends { kind?: string | null; name: string }>(docs: D[]): { title: string; docs: D[] }[] {
  const rank = (k: string | null | undefined) => { const i = DOC_KINDS.findIndex(([v]) => v === (k ?? "other")); return i < 0 ? DOC_KINDS.length : i; };
  const claimed = new Set(DOC_GROUPS.flatMap(g => g.kinds ?? []));
  return DOC_GROUPS.map(g => ({
    title: g.title,
    docs: docs.filter(d => g.kinds ? g.kinds.includes(d.kind ?? "other") : !claimed.has(d.kind ?? "other"))
      .map((d, i) => ({ d, i })).sort((a, b) => rank(a.d.kind) - rank(b.d.kind) || a.i - b.i).map(x => x.d),
  })).filter(g => g.docs.length);
}

export const PERFORMANCE_TYPES = ["theatre", "arena", "outdoor", "club", "conference", "hotel", "other"];
export const PLACE_TYPES = ["workshop", "warehouse", "supplier"];
export const ALL_VENUE_TYPES = [...PERFORMANCE_TYPES, ...PLACE_TYPES];
export const isPlace = (type: string | null | undefined) => PLACE_TYPES.includes(type ?? "");
/** The Finance supplier id sent with a venue save: a positive whole number, or null to unlink. */
export const supplierIdOf = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0) ? v : typeof v === "string" && /^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null;
export const CONTACT_ROLES = ["Technical manager", "Stage door", "Get-in / dock", "Deliveries (on the day)", "Box office", "Marketing", "General manager", "Production manager"];

export const SECTIONS: Section[] = [
  { key: "details", title: "Directory details", table: "venue", fields: [
    { key: "aliases", label: "Other names", kind: "long", hint: "One per line: old names, short names" },
    { key: "operator", label: "Owner or operator", kind: "text", hint: "e.g. ATG, Trafalgar, Ambassadors" },
    { key: "country", label: "Country (code)", kind: "text", hint: "GB, IE, FR…" },
    { key: "techSpecDate", label: "Tech spec dated", kind: "date" },
  ] },
  { key: "getin", title: "Get-in and unloading", table: "dropOff", fields: [
    { key: "loadingAddress", label: "Loading address", kind: "text", hint: "If not the front address" },
    { key: "loadingPostcode", label: "Loading postcode", kind: "text" },
    { key: "what3words", label: "what3words: dock or gate", kind: "text" },
    { key: "stageDoorW3w", label: "what3words: stage door", kind: "text" },
    { key: "parkingW3w", label: "what3words: parking", kind: "text" },
    { key: "accessTimes", label: "Access times", kind: "long", hint: "When trucks can arrive and unload" },
    { key: "curfew", label: "Curfew and noise limits", kind: "long" },
    { key: "maxVehicle", label: "Largest vehicle", kind: "text", hint: "e.g. 13.6m artic, 18t rigid max" },
    { key: "heightLimitMm", label: "Road height limit", kind: "mm" },
    { key: "widthLimitMm", label: "Road width limit", kind: "mm" },
    { key: "weightLimitKg", label: "Road weight limit", kind: "kg" },
    { key: "lengthLimitMm", label: "Road length limit", kind: "mm" },
    { key: "dockType", label: "Dock type", kind: { choice: DOCK_TYPES } },
    { key: "dockHeightMm", label: "Dock height", kind: "mm" },
    { key: "bays", label: "Trucks at once", kind: "int" },
    { key: "doorWidthMm", label: "Get-in door width", kind: "mm" },
    { key: "doorHeightMm", label: "Get-in door height", kind: "mm" },
    { key: "liftDoorWidthMm", label: "Lift door width", kind: "mm" },
    { key: "liftDoorHeightMm", label: "Lift door height", kind: "mm" },
    { key: "liftFloorWidthMm", label: "Lift floor width", kind: "mm" },
    { key: "liftFloorDepthMm", label: "Lift floor depth", kind: "mm" },
    { key: "liftLimitKg", label: "Lift weight limit", kind: "kg" },
    { key: "pushDistanceMm", label: "Push distance dock to stage", kind: "mm" },
    { key: "stageLevel", label: "Stage from the dock", kind: { choice: STAGE_LEVELS } },
    { key: "unloadingNotes", label: "Ground, ramps, stairs", kind: "long" },
    { key: "forkliftOnSite", label: "Forklift on site", kind: "bool" },
    { key: "parkingNotes", label: "Where the truck waits or parks", kind: "long" },
    { key: "permits", label: "Permits or booking needed", kind: "long", hint: "Parking suspension, council permit, dock booking" },
    { key: "emissionZone", label: "Low-emission or permit zone", kind: "text", hint: "ULEZ, CAZ, DVS" },
    { key: "dockNotes", label: "Dock notes", kind: "long" },
  ] },
  { key: "stage", title: "Stage", table: "detail", fields: [
    { key: "stageType", label: "Stage type", kind: { choice: STAGE_TYPES } },
    { key: "stageWidthMm", label: "Stage width", kind: "mm" },
    { key: "stageDepthMm", label: "Stage depth", kind: "mm" },
    { key: "settingLineDepthMm", label: "Depth from setting line", kind: "mm" },
    { key: "prosWidthMm", label: "Proscenium width", kind: "mm" },
    { key: "prosHeightMm", label: "Proscenium height", kind: "mm" },
    { key: "wingLeftMm", label: "Wing width stage left", kind: "mm" },
    { key: "wingRightMm", label: "Wing width stage right", kind: "mm" },
    { key: "gridHeightMm", label: "Grid height", kind: "mm" },
    { key: "flyTowerHeightMm", label: "Fly tower height", kind: "mm" },
    { key: "rake", label: "Raked stage", kind: "bool" },
    { key: "rakeRatio", label: "Rake", kind: "text", hint: "e.g. 1:24" },
    { key: "floorSurface", label: "Stage floor", kind: "text" },
    { key: "floorScrewOk", label: "Can we screw into the floor", kind: "bool" },
    { key: "floorLoad", label: "Floor load", kind: "text" },
    { key: "pit", label: "Orchestra pit", kind: "long", hint: "Size, can it be covered" },
    { key: "crossover", label: "Crossover", kind: "long", hint: "Behind or under" },
  ] },
  { key: "rigging", title: "Flying and power", table: "detail", fields: [
    { key: "flyingSystem", label: "Flying system", kind: { choice: FLYING_SYSTEMS } },
    { key: "flyBars", label: "Number of bars", kind: "int" },
    { key: "flyBarLengthMm", label: "Bar length", kind: "mm" },
    { key: "flyBarSpacingMm", label: "Bar spacing", kind: "mm" },
    { key: "flyBarLimitKg", label: "Bar weight limit", kind: "kg", inKg: true },
    { key: "power", label: "Power supplies", kind: "long", hint: "Lighting, sound, automation: amps, phase, connectors" },
  ] },
  { key: "backstage", title: "Backstage", table: "detail", fields: [
    { key: "principalRooms", label: "Principal rooms", kind: "int" },
    { key: "chorusRooms", label: "Chorus rooms", kind: "int" },
    { key: "showers", label: "Showers in all", kind: "int" },
    { key: "quickChange", label: "Quick-change areas", kind: "long" },
    { key: "wardrobeLocation", label: "Wardrobe: where", kind: "text" },
    { key: "washers", label: "Washing machines", kind: "int" },
    { key: "dryers", label: "Dryers", kind: "int" },
    { key: "irons", label: "Irons", kind: "int" },
    { key: "rails", label: "Rails", kind: "int" },
    { key: "greenRoom", label: "Green room", kind: "text" },
    { key: "bandRoom", label: "Band room", kind: "text" },
    { key: "productionOffice", label: "Production office", kind: "text" },
    { key: "smOffice", label: "Stage management office", kind: "text" },
    { key: "wifi", label: "Wi-fi for the company", kind: "text" },
    { key: "stageDoorAddress", label: "Stage door address", kind: "text" },
    { key: "stageDoorPhone", label: "Stage door phone", kind: "text" },
    { key: "accessRoutes", label: "Accessible routes backstage", kind: "long" },
    { key: "localArea", label: "Local area", kind: "long", hint: "Food, gyms, physio, late-night transport" },
    { key: "companyParking", label: "Company and crew parking", kind: "long" },
  ] },
  { key: "safety", title: "Health and safety", table: "detail", fields: [
    { key: "firstAid", label: "First aid", kind: "long" },
    { key: "fireExits", label: "Fire exits", kind: "long" },
    { key: "evacuation", label: "Evacuation", kind: "long" },
    { key: "riskAssessment", label: "Risk assessment", kind: "long" },
    { key: "venueRules", label: "Venue rules", kind: "long", hint: "Haze, pyro, naked flame, working at height" },
  ] },
  { key: "green", title: "Sustainability", table: "detail", fields: [
    { key: "greenTariff", label: "Green energy tariff", kind: "bool" },
    { key: "energySupplier", label: "Energy supplier", kind: "text" },
    { key: "recycling", label: "Recycling and waste at the dock", kind: "long" },
    { key: "nearestStation", label: "Nearest station or public transport", kind: "text" },
  ] },
];

export const SECTION_KEYS = SECTIONS.map(s => s.key);
export const sectionOf = (key: string) => SECTIONS.find(s => s.key === key) ?? null;

/** When a section's details count as old (shown as "may be out of date"). */
export const STALE_DAYS = 730;
export const isStale = (iso: string | null | undefined, now = new Date()) =>
  !!iso && now.getTime() - new Date(iso).getTime() > STALE_DAYS * 86400000;

/** Contacts change faster than buildings: one not confirmed for a year is flagged (14 Dec 2026). */
export const CONTACT_STALE_DAYS = 365;
export const contactIsStale = (iso: string | Date | null | undefined, now = new Date()) =>
  !iso || now.getTime() - new Date(iso).getTime() > CONTACT_STALE_DAYS * 86400000;

export class DirectoryInputError extends Error {}

const MAX_TEXT = 200, MAX_LONG = 4000, MAX_MM = 1_000_000, MAX_KG = 100_000, MAX_INT = 10_000;

function value(field: Field, raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === "") return null;
  const k = field.kind;
  const bad = (why: string) => new DirectoryInputError(`${field.label}: ${why}`);
  if (k === "text" || k === "long") {
    if (typeof raw !== "string") throw bad("must be text");
    const t = raw.trim();
    const max = k === "text" ? MAX_TEXT : MAX_LONG;
    if (t.length > max) throw bad(`keep it under ${max} characters`);
    return t || null;
  }
  if (k === "mm" || k === "kg" || k === "int") {
    const max = k === "mm" ? MAX_MM : k === "kg" ? MAX_KG : MAX_INT;
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > max) throw bad("must be a whole number");
    return raw;
  }
  if (k === "bool") {
    if (typeof raw !== "boolean") throw bad("must be yes or no");
    return raw;
  }
  if (k === "date") {
    if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(raw) || isNaN(Date.parse(raw))) throw bad("must be a date");
    return new Date(raw.slice(0, 10) + "T00:00:00Z");
  }
  if (typeof raw !== "string" || !k.choice.some(([v]) => v === raw)) throw bad("isn't one of the choices");
  return raw;
}

/** Any list of fields from a request body, missing ones as null (the venue fit check's tour needs use this too). */
export function parseFields(fields: Field[], body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) out[f.key] = value(f, body[f.key]);
  return out;
}

/** A whole section from a request body: every field, missing ones as null (saving replaces the section). */
export function parseSection(key: string, body: Record<string, unknown>): Record<string, unknown> {
  const section = sectionOf(key);
  if (!section) throw new DirectoryInputError("Unknown section");
  const out = parseFields(section.fields, body);
  if (key === "details") {
    const c = out.country as string | null;
    if (c && !/^[A-Za-z]{2}$/.test(c)) throw new DirectoryInputError("Country: use the two-letter code, e.g. GB");
    out.country = c ? c.toUpperCase() : "GB";
  }
  return out;
}

export type Room = {
  name: string; floor: string | null; side: string | null; capacity: number | null;
  shower: boolean | null; toilet: boolean | null; sink: boolean | null; stepFree: boolean | null;
  toStage: string | null; notes: string | null;
};
export const MAX_ROOMS = 80;
const ROOM_FIELDS: Field[] = [
  { key: "name", label: "Room", kind: "text" },
  { key: "floor", label: "Floor", kind: "text" },
  { key: "side", label: "Side", kind: { choice: ROOM_SIDES } },
  { key: "capacity", label: "People", kind: "int" },
  { key: "shower", label: "Shower", kind: "bool" },
  { key: "toilet", label: "Toilet", kind: "bool" },
  { key: "sink", label: "Sink", kind: "bool" },
  { key: "stepFree", label: "Step-free", kind: "bool" },
  { key: "toStage", label: "To the stage", kind: "text" },
  { key: "notes", label: "Notes", kind: "long" },
];

/** The dressing room list, in order. Each room needs a name. */
export function parseRooms(raw: unknown): Room[] {
  if (!Array.isArray(raw)) throw new DirectoryInputError("rooms must be a list");
  if (raw.length > MAX_ROOMS) throw new DirectoryInputError(`At most ${MAX_ROOMS} dressing rooms`);
  return raw.map((r, i) => {
    if (!r || typeof r !== "object" || Array.isArray(r)) throw new DirectoryInputError(`Room ${i + 1} isn't a room`);
    const out: Record<string, unknown> = {};
    for (const f of ROOM_FIELDS) out[f.key] = value(f, (r as Record<string, unknown>)[f.key]);
    if (!out.name) throw new DirectoryInputError(`Room ${i + 1}: give it a name or number`);
    return out as Room;
  });
}

/** The checked-dates map from the stored JSON. */
export function readChecked(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, d]) => typeof d === "string")) as Record<string, string> : {};
  } catch { return {}; }
}

// ---------- showing values ----------

/** 10500 → "10.5 m (34′ 5″)". */
export function showMm(mm: number | null | undefined): string | null {
  if (mm == null) return null;
  const m = (mm / 1000).toLocaleString("en-GB", { maximumFractionDigits: 2 });
  const inches = Math.round(mm / 25.4);
  return `${m} m (${Math.floor(inches / 12)}′ ${inches % 12}″)`;
}
/** 18000 → "18 t"; under a tonne in kg. */
export function showKg(kg: number | null | undefined): string | null {
  if (kg == null) return null;
  return kg >= 1000 ? `${(kg / 1000).toLocaleString("en-GB", { maximumFractionDigits: 2 })} t` : `${kg} kg`;
}

export function showValue(field: Field, v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const k = field.kind;
  if (k === "mm") return showMm(v as number);
  if (k === "kg") return field.inKg ? `${(v as number).toLocaleString("en-GB")} kg` : showKg(v as number);
  if (k === "bool") return v ? "Yes" : "No";
  if (k === "int") return String(v);
  if (k === "date") return new Date(v as string).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  if (typeof k === "object") return k.choice.find(([c]) => c === v)?.[1] ?? String(v);
  return String(v);
}

// ---------- form input (the page types metres and tonnes) ----------

/** What goes in the form box for a stored value. */
export function toInput(field: Field, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (field.kind === "mm") return String(Math.round(v as number) / 1000);
  if (field.kind === "kg") return String(field.inKg ? v : (v as number) / 1000);
  if (field.kind === "bool") return v ? "yes" : "no";
  if (field.kind === "date") return String(v).slice(0, 10);
  return String(v);
}

/** The stored value for what was typed: metres → mm, tonnes → kg. Throws on nonsense. */
export function fromInput(field: Field, s: string): unknown {
  const t = s.trim();
  if (!t) return null;
  const num = (x: string) => {
    const n = Number(x.replace(/,/g, ""));
    if (!isFinite(n) || n < 0) throw new DirectoryInputError(`${field.label}: type a number`);
    return n;
  };
  if (field.kind === "mm") return Math.round(num(t) * 1000);
  if (field.kind === "kg") return Math.round(num(t) * (field.inKg ? 1 : 1000));
  if (field.kind === "int") {
    const n = num(t);
    if (!Number.isInteger(n)) throw new DirectoryInputError(`${field.label}: type a whole number`);
    return n;
  }
  if (field.kind === "bool") return t === "yes" ? true : t === "no" ? false : null;
  return t;
}

/** The unit beside a form box. */
export const unitOf = (field: Field) => field.kind === "mm" ? "m" : field.kind === "kg" ? (field.inKg ? "kg" : "t") : "";
