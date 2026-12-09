// Storage, stage 1 (9 Dec 2026): the rules for spaces, the site map and stacks. Browser-safe and pure,
// so the page, the routes and the tests share one copy.

export const MAP_W = 1000;
export const MAP_H = 620;

export const KINDS = {
  container40: { label: "40ft container", short: "40ft", w: 130, h: 32, inside: false },
  container20: { label: "20ft container", short: "20ft", w: 65, h: 32, inside: false },
  bay: { label: "Bay", short: "Bay", w: 100, h: 70, inside: true },
  racking: { label: "Racking", short: "Racking", w: 100, h: 70, inside: true },
  cage: { label: "Cage", short: "Cage", w: 100, h: 70, inside: true },
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_LIST = Object.keys(KINDS) as Kind[];
export const isKind = (k: unknown): k is Kind => typeof k === "string" && k in KINDS;
export const isContainer = (k: string) => k === "container20" || k === "container40";

export type SpaceRow = {
  id: number; code: string; kind: string; x: number; y: number; turned: boolean; planned: boolean;
  outOfUse: boolean; outOfUseReason: string | null; notes: string | null; stackedOnId: number | null;
  // Stage 2: the booking that decides what the map shows today (Full, Reserved or Pencilled)
  booking?: { id: number; number: string; who: string | null; state: string } | null;
};

/** Width and height on the map (a turned container stands end-on). */
export function footprint(s: { kind: string; turned?: boolean }) {
  const k = isKind(s.kind) ? KINDS[s.kind] : KINDS.bay;
  return s.turned && !k.inside ? { w: k.h, h: k.w } : { w: k.w, h: k.h };
}

/** Keep a space inside the map. */
export function clampPos(x: number, y: number, s: { kind: string; turned?: boolean }) {
  const { w, h } = footprint(s);
  const r = (n: number) => (Number.isFinite(n) ? Math.round(n) : 0);
  return { x: Math.min(Math.max(0, r(x)), MAP_W - w), y: Math.min(Math.max(0, r(y)), MAP_H - h) };
}

export const CODE_RE = /^[A-Z0-9][A-Z0-9-]{0,11}$/;
export const cleanCode = (c: unknown) => (typeof c === "string" ? c.trim().toUpperCase().replace(/\s+/g, "-") : "");

/** The next free code for a kind: C08 for containers, IN-7 inside, P01 for a planned plot. */
export function nextCode(kind: string, planned: boolean, taken: string[]) {
  const set = new Set(taken.map(t => t.toUpperCase()));
  const [prefix, pad] = planned ? ["P", 2] : isContainer(kind) ? ["C", 2] : ["IN-", 1];
  for (let n = 1; n < 1000; n++) {
    const code = `${prefix}${String(n).padStart(pad, "0")}`;
    if (!set.has(code)) return code;
  }
  return `${prefix}${Date.now() % 10000}`;
}

/** Ground (on its own), Bottom (something on it), Top (on another) or Inside. */
export function tierOf(s: Pick<SpaceRow, "id" | "kind" | "stackedOnId">, all: Pick<SpaceRow, "stackedOnId">[]) {
  if (isKind(s.kind) && KINDS[s.kind].inside) return "Inside";
  if (s.stackedOnId) return "Top";
  if (all.some(o => o.stackedOnId === s.id)) return "Bottom";
  return "Ground";
}

/** Stage 1 status: bookings (stage 2) add Reserved, Part and Full. */
export function statusOf(s: Pick<SpaceRow, "planned" | "outOfUse"> & { booking?: SpaceRow["booking"] }) {
  if (s.planned) return "Planned";
  if (s.outOfUse) return "Out of use";
  return s.booking?.state ?? "Free";
}

/**
 * Can `top` go on `bottom`? Containers only, two high at most, the top no longer than the bottom,
 * and a planned plot only on a planned plot (and a real one only on a real one).
 */
export function stackProblem(top: SpaceRow, bottom: SpaceRow, all: SpaceRow[]): string | null {
  if (top.id === bottom.id) return "A container can't go on itself";
  if (!isContainer(top.kind) || !isContainer(bottom.kind)) return "Only containers can be stacked";
  if (bottom.stackedOnId) return `${bottom.code} is already on top of another container: two high is the most`;
  if (all.some(o => o.stackedOnId === top.id)) return `${top.code} has a container on it: take that off first`;
  const onBottom = all.find(o => o.stackedOnId === bottom.id);
  if (onBottom && onBottom.id !== top.id) return `${onBottom.code} is already on ${bottom.code}`;
  if (top.kind === "container40" && bottom.kind === "container20") return "A 40ft can't sit on a 20ft";
  if (top.planned !== bottom.planned) return top.planned ? "A planned plot can only go on another planned plot" : "A container can't go on a planned plot";
  return null;
}

export class StorageInputError extends Error {}

const NOTE_MAX = 1000;
const text = (v: unknown, max: number) => {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") throw new StorageInputError("Give that as text");
  const t = v.trim();
  if (t.length > max) throw new StorageInputError(`Keep it under ${max} characters`);
  return t || null;
};

/** The fields a space can be given or changed. Throws StorageInputError on anything wrong. */
export function parseSpace(body: Record<string, unknown>, creating: boolean) {
  const out: { code?: string; kind?: Kind; x?: number; y?: number; turned?: boolean; planned?: boolean; outOfUse?: boolean; outOfUseReason?: string | null; notes?: string | null } = {};
  if (body.kind !== undefined || creating) {
    if (!isKind(body.kind)) throw new StorageInputError("Choose what kind of space it is");
    out.kind = body.kind;
  }
  if (body.code !== undefined) {
    const code = cleanCode(body.code);
    if (!CODE_RE.test(code)) throw new StorageInputError("Give it a short number like C08 or IN-7 (letters, numbers and dashes)");
    out.code = code;
  }
  for (const k of ["x", "y"] as const) {
    if (body[k] === undefined) continue;
    const n = Number(body[k]);
    if (!Number.isFinite(n)) throw new StorageInputError("That place on the map isn't right");
    out[k] = Math.round(n);
  }
  for (const k of ["turned", "planned", "outOfUse"] as const) {
    if (body[k] === undefined) continue;
    if (typeof body[k] !== "boolean") throw new StorageInputError("Tick or untick it");
    out[k] = body[k] as boolean;
  }
  const reason = text(body.outOfUseReason, 200);
  if (reason !== undefined) out.outOfUseReason = reason;
  const notes = text(body.notes, NOTE_MAX);
  if (notes !== undefined) out.notes = notes;
  return out;
}

// ── Map areas: the building, the planned area and labels drawn behind the spaces ──────────────────
export type MapArea = { id: string; label: string; kind: "building" | "planned" | "zone" | "fence"; x: number; y: number; w: number; h: number };
export const AREAS_KEY = "storage.mapAreas";
export const DEFAULT_AREAS: MapArea[] = [
  { id: "unit2", label: "Unit 2 · inside storage", kind: "building", x: 40, y: 40, w: 380, h: 240 },
  { id: "yard", label: "Yard · containers", kind: "zone", x: 40, y: 330, w: 560, h: 240 },
  { id: "planned", label: "Planned · room for about 20 more", kind: "planned", x: 770, y: 40, w: 190, h: 530 },
  { id: "loading", label: "Loading area", kind: "zone", x: 460, y: 40, w: 180, h: 140 },
  { id: "fence", label: "Fence", kind: "fence", x: 40, y: 590, w: 700, h: 2 },
];

export function parseAreas(v: unknown): MapArea[] {
  if (!Array.isArray(v)) throw new StorageInputError("Send the map areas as a list");
  if (v.length > 30) throw new StorageInputError("Thirty areas at most");
  const seen = new Set<string>();
  return v.map((a: Record<string, unknown>) => {
    const id = typeof a?.id === "string" && /^[a-z0-9-]{1,30}$/.test(a.id) ? a.id : null;
    if (!id || seen.has(id)) throw new StorageInputError("Each area needs its own id");
    seen.add(id);
    const label = typeof a.label === "string" ? a.label.trim().slice(0, 60) : "";
    const kind = (["building", "planned", "zone", "fence"] as const).find(k => k === a.kind);
    if (!kind) throw new StorageInputError("Unknown kind of area");
    const n = (x: unknown, lo: number, hi: number) => Math.min(Math.max(lo, Math.round(Number(x) || 0)), hi);
    const w = n(a.w, 2, MAP_W), h = n(a.h, 2, MAP_H);
    return { id, label, kind, x: n(a.x, 0, MAP_W - w), y: n(a.y, 0, MAP_H - h), w, h };
  });
}

/** The 7 containers to start from (4 × 20ft and 3 × 40ft) in a row in the yard, to drag into place. */
export function startingYard(): { code: string; kind: Kind; x: number; y: number }[] {
  const list: { code: string; kind: Kind }[] = [
    { code: "C01", kind: "container40" }, { code: "C02", kind: "container40" }, { code: "C03", kind: "container40" },
    { code: "C04", kind: "container20" }, { code: "C05", kind: "container20" }, { code: "C06", kind: "container20" }, { code: "C07", kind: "container20" },
  ];
  let x = 56; // 754 units wide with 8 between, clear of the planned area
  return list.map(s => { const at = { ...s, x, y: 420 }; x += KINDS[s.kind].w + 8; return at; });
}
