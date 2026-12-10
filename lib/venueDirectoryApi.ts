// Venue directory part 3 (6 Dec 2026): one link for every app (x-over, Night Run, Stagecycle) in place of the
// separate Night Run and x-over syncs. Contract: docs/VENUE_DIRECTORY_API.md.
// Each app calls with its own bearer token and says who it is in the X-Directory-App header. Apps never say
// the data comes from the PSG Hub (Toby's naming rule): to them it's "the venue directory".
// Changes: PSG staff's go straight in ("direct"); everyone else's wait in one queue in the Hub
// (Venues › Suggestions) for PSG staff to approve (Toby, 6 Dec).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { makeGuard, text, InputError } from "@/lib/night-run-sync";
import { ALL_VENUE_TYPES, PLACE_TYPES, SECTIONS, parseRooms, parseSection, sectionOf, readChecked, showValue, DirectoryInputError, type Room } from "@/lib/venueDirectoryCore";
import { techSpecsJson } from "@/lib/xover-sync";

export const APPS = {
  xover: { label: "x-over", env: "XOVER_SYNC_TOKEN" },
  nightrun: { label: "Night Run", env: "NIGHT_RUN_SYNC_TOKEN" },
  stagecycle: { label: "Stagecycle", env: "STAGECYCLE_SYNC_TOKEN" },
} as const;
export type AppKey = keyof typeof APPS;
const guards = Object.fromEntries(Object.entries(APPS).map(([k, a]) => [k, makeGuard(a.env)])) as Record<AppKey, ReturnType<typeof makeGuard>>;

/** Which app is calling, after its token checks out; or the response to send. */
export function directoryGuard(req: NextRequest): { app: AppKey } | { response: NextResponse } {
  const app = (req.headers.get("x-directory-app") ?? "").toLowerCase() as AppKey;
  if (!(app in APPS)) return { response: NextResponse.json({ error: "Say which app is calling in the X-Directory-App header" }, { status: 400 }) };
  const denied = guards[app](req);
  return denied ? { response: denied } : { app };
}

/** Supplier places (workshops, warehouses, suppliers' yards) are for Night Run only (Toby, 6 Dec 2026): every
 *  query an app makes is narrowed by this, so to x-over and Stagecycle those places don't exist. */
export const seenBy = (app: AppKey) => app === "nightrun" ? {} : { type: { notIn: PLACE_TYPES } };

export const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

// ---------- what apps send ----------

/** The venue's own fields an app may set. */
export const BASE_FIELDS = ["name", "type", "address", "city", "postcode", "phone", "email", "website", "techSpecUrl", "capacity", "techNotes"] as const;
const LIMITS: Record<string, number> = { name: 200, type: 50, address: 500, city: 100, postcode: 20, phone: 50, email: 200, website: 500, techSpecUrl: 1000, techNotes: 8000 };

export type Changes = {
  venue?: Record<string, string | number | null>;
  sections?: Record<string, Record<string, unknown>>;
  rooms?: Room[];
};
export type By = { name: string; email: string | null; company: string | null };

function parseBase(raw: unknown, requireName: boolean, app?: AppKey): Record<string, string | number | null> | undefined {
  if (raw === undefined) {
    if (requireName) throw new InputError("A new venue needs changes.venue.name");
    return undefined;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new InputError("changes.venue must be an object");
  const body = raw as Record<string, unknown>;
  const unknown = Object.keys(body).filter(k => !(BASE_FIELDS as readonly string[]).includes(k));
  if (unknown.length) throw new InputError(`Unknown venue field: ${unknown.join(", ")}`);
  const out: Record<string, string | number | null> = {};
  for (const k of BASE_FIELDS) {
    if (!(k in body)) continue;
    if (k === "capacity") {
      const v = body.capacity;
      if (v !== null && (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 200000)) throw new InputError("capacity must be a whole number (0–200000)");
      out.capacity = v as number | null;
    } else if (k === "type") {
      const t = text(body, k, LIMITS.type)?.toLowerCase() ?? "";
      if (PLACE_TYPES.includes(t) && app && app !== "nightrun") throw new InputError(`type ${t} is for Night Run only`);
      out.type = ALL_VENUE_TYPES.includes(t) ? t : "other";
    } else if (k === "techSpecUrl") {
      // Opened by people at every company, so only a web link (x-over audit PF1)
      const u = text(body, k, LIMITS[k]);
      if (u && !/^https?:\/\/[^\s]+$/i.test(u)) throw new InputError("techSpecUrl must be a web link starting http:// or https://");
      out.techSpecUrl = u;
    } else out[k] = text(body, k, LIMITS[k]);
  }
  if ("name" in out && !out.name) throw new InputError("name can't be empty");
  if (requireName && !out.name) throw new InputError("A new venue needs changes.venue.name");
  return out;
}

/** A section change: only the fields sent change; null clears one. Unknown fields are refused. */
function parseSectionPartial(key: string, raw: unknown): Record<string, unknown> {
  const section = sectionOf(key);
  if (!section) throw new InputError(`Unknown section: ${key}`);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new InputError(`changes.sections.${key} must be an object`);
  const body = raw as Record<string, unknown>;
  const known = section.fields.map(f => f.key);
  const unknown = Object.keys(body).filter(k => !known.includes(k));
  if (unknown.length) throw new InputError(`Unknown field in ${key}: ${unknown.join(", ")}`);
  let full: Record<string, unknown>;
  try { full = parseSection(key, body); } catch (e) {
    if (e instanceof DirectoryInputError) throw new InputError(e.message);
    throw e;
  }
  return Object.fromEntries(Object.keys(body).map(k => [k, full[k]]));
}

export function parseChanges(raw: unknown, opts: { newVenue: boolean; app?: AppKey }): Changes {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new InputError("changes must be an object");
  const body = raw as Record<string, unknown>;
  const unknown = Object.keys(body).filter(k => !["venue", "sections", "rooms"].includes(k));
  if (unknown.length) throw new InputError(`Unknown part of changes: ${unknown.join(", ")}`);
  const out: Changes = {};
  const venue = parseBase(body.venue, opts.newVenue, opts.app);
  if (venue && Object.keys(venue).length) out.venue = venue;
  if (body.sections !== undefined) {
    if (!body.sections || typeof body.sections !== "object" || Array.isArray(body.sections)) throw new InputError("changes.sections must be an object");
    const s: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(body.sections as Record<string, unknown>)) {
      const part = parseSectionPartial(k, v);
      if (Object.keys(part).length) s[k] = part;
    }
    if (Object.keys(s).length) out.sections = s;
  }
  if (body.rooms !== undefined) {
    try { out.rooms = parseRooms(body.rooms); } catch (e) {
      if (e instanceof DirectoryInputError) throw new InputError(e.message);
      throw e;
    }
  }
  if (!out.venue && !out.sections && !out.rooms) throw new InputError("Nothing to change");
  return out;
}

export function parseBy(raw: unknown): By {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new InputError("by must say who made the change: { name, email, company }");
  const b = raw as Record<string, unknown>;
  const name = text(b, "name", 200);
  if (!name) throw new InputError("by.name is required");
  return { name, email: text(b, "email", 200), company: text(b, "company", 200) };
}

// ---------- applying ----------

/** Apply changes to a venue (or make a new one). Sections saved count as checked today. Returns the venue id. */
export async function applyChanges(venueId: number | null, c: Changes): Promise<number> {
  const id = venueId ?? (await prisma.venue.create({ data: { name: String(c.venue!.name), type: String(c.venue!.type ?? "theatre") }, select: { id: true } })).id;
  const venue = await prisma.venue.findUnique({ where: { id }, select: { checkedAt: true } });
  const checked = readChecked(venue?.checkedAt);
  const now = new Date().toISOString();
  const ops = [];
  const venueData: Record<string, unknown> = { ...(c.venue ?? {}) };
  for (const [key, data] of Object.entries(c.sections ?? {})) {
    const table = sectionOf(key)!.table;
    checked[key] = now;
    if (table === "venue") Object.assign(venueData, data);
    else if (table === "dropOff") ops.push(prisma.venueDropOff.upsert({ where: { venueId: id }, create: { venueId: id, ...data }, update: data }));
    else ops.push(prisma.venueDetail.upsert({ where: { venueId: id }, create: { venueId: id, ...data }, update: data }));
  }
  if (c.rooms) {
    checked.rooms = now;
    ops.push(prisma.venueDressingRoom.deleteMany({ where: { venueId: id } }));
    ops.push(prisma.venueDressingRoom.createMany({ data: c.rooms.map((r, i) => ({ ...r, venueId: id, position: i })) }));
  }
  ops.push(prisma.venue.update({ where: { id }, data: { ...venueData, checkedAt: JSON.stringify(checked) } }));
  await prisma.$transaction(ops);
  return id;
}

// ---------- what apps get ----------

export const VENUE_OUT = {
  id: true, name: true, type: true, address: true, city: true, postcode: true, country: true, phone: true, email: true,
  website: true, techSpecUrl: true, capacity: true, techNotes: true, techSpecs: true, techSpecName: true, techSpecMime: true, techSpecDate: true,
  aliases: true, operator: true, checkedAt: true, sizesToCheck: true, updatedAt: true,
  techSpecFileKey: true,
  contacts: { select: { id: true, name: true, role: true, phone: true, email: true }, orderBy: { id: "asc" as const } },
  dropOff: true, detail: true,
  dressingRooms: { orderBy: [{ position: "asc" as const }, { id: "asc" as const }] },
};

type Row = Record<string, unknown> & { id: number; updatedAt: Date; techSpecs: string | null; techSpecName: string | null; techSpecMime: string | null; techSpecFileKey: string | null; checkedAt: string | null; sizesToCheck: string | null; dropOff: Record<string, unknown> | null; detail: Record<string, unknown> | null; dressingRooms: Record<string, unknown>[] };

const strip = (o: Record<string, unknown> | null, drop: string[]) => o ? Object.fromEntries(Object.entries(o).filter(([k]) => !drop.includes(k))) : null;

/** One venue as the apps see it. hasFile: whether a tech spec file can be fetched. */
export function venueOut(v: Row, hasFile: boolean) {
  const { techSpecs, techSpecName, techSpecMime, techSpecFileKey: _key, checkedAt, sizesToCheck: _check, dropOff, detail, dressingRooms, updatedAt, ...rest } = v;
  void _key; void _check;
  const sections: Record<string, Record<string, unknown>> = {};
  for (const s of SECTIONS) {
    if (s.table === "venue") continue;
    const src = s.table === "dropOff" ? dropOff : detail;
    sections[s.key] = Object.fromEntries(s.fields.map(f => [f.key, src?.[f.key] ?? null]));
  }
  return {
    ...rest,
    updatedAt: updatedAt.toISOString(),
    checkedAt: readChecked(checkedAt),
    techSpecs: techSpecsJson(techSpecs),
    techSpecFile: hasFile ? { name: techSpecName ?? "Tech spec", mime: techSpecMime ?? "application/octet-stream" } : null,
    sections,
    rooms: dressingRooms.map(r => strip(r, ["venueId", "createdAt", "updatedAt", "position"])),
  };
}

/** The tech spec file exists, without loading it. */
export async function withFiles(ids: number[]): Promise<Set<number>> {
  return new Set((await prisma.venue.findMany({
    where: { id: { in: ids }, OR: [{ techSpecFileKey: { not: null } }, { techSpecFile: { not: null } }] },
    select: { id: true },
  })).map(v => v.id));
}

// ---------- suggestions, for PSG staff ----------

export type Line = { part: string; label: string; from: string | null; to: string | null };
const BASE_LABELS: Record<string, string> = { name: "Name", type: "Type", address: "Address", city: "Town", postcode: "Postcode", phone: "Phone", email: "Email", website: "Website", techSpecUrl: "Tech spec link", capacity: "Capacity", techNotes: "Technical notes" };

/** What a suggestion would change, line by line, against the venue as it is now (null = a new venue). */
export async function describeChanges(venueId: number | null, c: Changes): Promise<Line[]> {
  const v = venueId ? await prisma.venue.findUnique({ where: { id: venueId }, select: { name: true, type: true, address: true, city: true, postcode: true, phone: true, email: true, website: true, techSpecUrl: true, capacity: true, techNotes: true, aliases: true, operator: true, country: true, techSpecDate: true, dropOff: true, detail: true, dressingRooms: { orderBy: { position: "asc" } } } }) : null;
  const cur = (v ?? {}) as Record<string, unknown>;
  const s = (x: unknown) => x === null || x === undefined || x === "" ? null : String(x);
  const lines: Line[] = [];
  for (const [k, to] of Object.entries(c.venue ?? {})) lines.push({ part: "Details", label: BASE_LABELS[k] ?? k, from: s(cur[k]), to: s(to) });
  for (const [key, data] of Object.entries(c.sections ?? {})) {
    const sec = sectionOf(key)!;
    const src = (sec.table === "venue" ? cur : sec.table === "dropOff" ? cur.dropOff : cur.detail) as Record<string, unknown> | null;
    for (const [fk, to] of Object.entries(data)) {
      const f = sec.fields.find(x => x.key === fk)!;
      const from = showValue(f, src?.[fk] ?? null), next = showValue(f, to);
      if (from !== next) lines.push({ part: sec.title, label: f.label, from, to: next });
    }
  }
  if (c.rooms) {
    const name = (r: { name: string; capacity?: number | null }) => r.capacity ? `${r.name} (${r.capacity})` : r.name;
    const before = ((cur.dressingRooms as Room[] | undefined) ?? []).map(name).join(", ") || null;
    lines.push({ part: "Dressing rooms", label: "Room list", from: before, to: c.rooms.map(name).join(", ") || null });
  }
  return lines;
}

export const readChanges = (raw: string): Changes => { try { return JSON.parse(raw) as Changes; } catch { return {}; } };

// ---------- taking a change from an app ----------

/**
 * A change from an app. direct (PSG staff in that app): applied now and logged. Otherwise it waits for PSG
 * staff in the Hub, and admins hear about it. Returns what happened, for the app to show.
 */
export async function submitChange(app: AppKey, venueId: number | null, changes: Changes, by: By, direct: boolean) {
  if (direct) {
    const id = await applyChanges(venueId, changes);
    const s = await prisma.venueSuggestion.create({
      data: { venueId: id, app, byName: by.name, byEmail: by.email, byCompany: by.company, changes: JSON.stringify(changes), status: "applied", reviewedAt: new Date() },
      select: { id: true },
    });
    return { status: "applied" as const, suggestionId: s.id, venueId: id };
  }
  const s = await prisma.venueSuggestion.create({
    data: { venueId, app, byName: by.name, byEmail: by.email, byCompany: by.company, changes: JSON.stringify(changes), status: "pending" },
    select: { id: true },
  });
  await tellStaff(app, venueId, changes, by).catch(() => {});
  return { status: "pending" as const, suggestionId: s.id, venueId };
}

async function tellStaff(app: AppKey, venueId: number | null, c: Changes, by: By) {
  const { notify } = await import("@/lib/clientPortal");
  const admins = await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } });
  const venue = venueId ? (await prisma.venue.findUnique({ where: { id: venueId }, select: { name: true } }))?.name : String(c.venue?.name ?? "a new venue");
  const who = by.company ? `${by.name} (${by.company})` : by.name;
  await notify(admins.map(a => a.id), {
    title: venueId ? `Venue change suggested: ${venue}` : `New venue suggested: ${venue}`,
    body: `${who}, from ${APPS[app].label}. Check it on Venues › Suggestions.`,
    link: "/venues?suggestions=1",
    kind: "venue_suggestion",
  });
}

/** PSG staff approve or turn down a waiting suggestion. */
export async function decideSuggestion(id: number, approve: boolean, userId: number, note: string | null): Promise<"ok" | "not_found" | "done" | "venue_gone"> {
  const s = await prisma.venueSuggestion.findUnique({ where: { id } });
  if (!s) return "not_found";
  if (s.status !== "pending") return "done";
  // Claim it first, so two people pressing at once can't both apply it
  const claimed = await prisma.venueSuggestion.updateMany({ where: { id, status: "pending" }, data: { status: approve ? "approved" : "rejected", reviewedById: userId, reviewedAt: new Date(), note } });
  if (!claimed.count) return "done";
  if (!approve) return "ok";
  if (s.venueId && !(await prisma.venue.findUnique({ where: { id: s.venueId }, select: { id: true } }))) {
    await prisma.venueSuggestion.update({ where: { id }, data: { status: "pending", reviewedById: null, reviewedAt: null, note: null } });
    return "venue_gone";
  }
  const venueId = await applyChanges(s.venueId, readChanges(s.changes));
  if (!s.venueId) await prisma.venueSuggestion.update({ where: { id }, data: { venueId } });
  return "ok";
}
