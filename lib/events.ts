// Events (build plan, 18 Dec 2026): who can open which event, the list, and making one. The rules themselves
// (types, sections, roles) are in lib/eventsCore so the browser can read them too.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { companyLimit } from "@/lib/companyScope";
import { eventsRoleOf, seesAllEvents, eventNumber, isEventType, isEventStatus, isClientType, type EventsRole, DEFAULT_TEAM_ROLES, cleanTeamRoles, type TeamRole } from "@/lib/eventsCore";
import { safeJson } from "@/lib/parse";
import { startChecklist } from "@/lib/eventChecklist";

export type EventViewer = { userId: number; role: string; permissions: string | null; eventsRole: EventsRole };

/** The signed-in person, if Events is theirs; else a 401 or 403 to send back. */
export async function eventsViewer(): Promise<EventViewer | { error: NextResponse }> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const r = eventsRoleOf(u.role, u.permissions ?? null);
  if (!r) return { error: NextResponse.json({ error: "Events isn't switched on for you. Ask an admin (Admin › Users)." }, { status: 403 }) };
  return { userId: Number(u.id), role: u.role ?? "member", permissions: u.permissions ?? null, eventsRole: r };
}

/** Which events this person sees: all for directors and Finance, else those whose team they're on; within the
 *  companies they can see. */
export async function eventWhere(v: EventViewer) {
  const prod: Record<string, unknown> = {};
  if (!seesAllEvents(v.eventsRole)) prod.team = { some: { userId: v.userId } };
  const limit = v.role === "admin" ? null : await companyLimit(v.userId);
  if (limit) prod.entityId = { in: limit };
  return Object.keys(prod).length ? { production: prod } : {};
}

const headerSelect = {
  id: true, name: true, logoUrl: true, color: true, venue: true, startDate: true, endDate: true, archived: true, entityId: true, eventOnly: true, productionManager: true, pmFee: true,
  venueRef: { select: { id: true, name: true, city: true } },
  bdClient: { select: { id: true, name: true } },
  team: { select: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" as const } },
} as const;

/** One event as this person may see it, or a 400/403/404. */
export async function requireEvent(id: string | number) {
  const v = await eventsViewer();
  if ("error" in v) return v;
  const eid = Number(id);
  if (!Number.isInteger(eid)) return { error: NextResponse.json({ error: "Invalid event" }, { status: 400 }) };
  const event = await prisma.eventRecord.findFirst({ where: { id: eid, ...(await eventWhere(v)) }, include: { production: { select: headerSelect } } });
  if (!event) {
    const there = await prisma.eventRecord.count({ where: { id: eid } });
    return { error: NextResponse.json({ error: there ? "You're not on this event's team. Ask its events lead to add you." : "Not found" }, { status: there ? 403 : 404 }) };
  }
  return { v, event };
}

export type LoadedEvent = Extract<Awaited<ReturnType<typeof requireEvent>>, { event: unknown }>["event"];

/** The event as the page and API send it: the record, its production header, and the events lead's name. */
export async function eventJson(event: LoadedEvent) {
  const lead = event.eventsLeadId ? await prisma.user.findUnique({ where: { id: event.eventsLeadId }, select: { id: true, name: true } }) : null;
  return { ...event, cameFrom: await cameFrom(event), sections: safeJson<Record<string, boolean>>(event.sections, {}), teamRoles: event.teamRoles == null ? DEFAULT_TEAM_ROLES : safeJson<TeamRole[]>(event.teamRoles, []), eventsLead: lead };
}

/** Where an event came from (stage 1.4), for the Overview: "Quote S-26-437, won 2 Dec". */
async function cameFrom(e: { quoteId: number | null; tenderId: number | null; copiedFromId: number | null }) {
  const dm = (d: Date | null) => (d ? `, won ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}` : "");
  if (e.quoteId) {
    const q = await prisma.quote.findUnique({ where: { id: e.quoteId }, select: { id: true, number: true, decidedAt: true } });
    if (q) return { label: `Quote ${q.number}${dm(q.decidedAt)}`, href: `/bd/quotes/${q.id}` };
  }
  if (e.tenderId) {
    const t = await prisma.tender.findUnique({ where: { id: e.tenderId }, select: { id: true, title: true, resultAt: true } });
    if (t) return { label: `Tender: ${t.title}${dm(t.resultAt)}`, href: `/tenders/${t.id}` };
  }
  if (e.copiedFromId) {
    const c = await prisma.eventRecord.findUnique({ where: { id: e.copiedFromId }, select: { id: true, production: { select: { name: true } } } });
    if (c) return { label: `A copy of ${c.production.name}`, href: `/events/${c.id}` };
  }
  return null;
}

/** The next EV-YY-NNN for a year. */
export async function nextEventNumber(year: number) {
  const prefix = eventNumber(year, 0).slice(0, 6); // "EV-27-"
  const last = await prisma.eventRecord.findMany({ where: { number: { startsWith: prefix } }, select: { number: true } });
  const n = last.reduce((m, r) => Math.max(m, Number(r.number?.slice(6)) || 0), 0);
  return eventNumber(year, n + 1);
}

const text = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const day = (v: unknown) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const d = new Date(v.slice(0, 10) + "T00:00:00.000Z");
  return Number.isNaN(d.getTime()) ? null : d;
};
const num = (v: unknown) => (v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : undefined);

/** Reads an event form (New event and Edit). Returns the fields to save, or an error message. `partial` leaves
 *  out what wasn't sent (Edit). */
export async function readEventForm(body: Record<string, unknown>, partial: boolean) {
  const has = (k: string) => !partial || k in body;
  const out: { ev: Record<string, unknown>; prod: Record<string, unknown> } = { ev: {}, prod: {} };
  if (has("name")) {
    const name = text(body.name, 200);
    if (!name) return { error: "Give the event a name" };
    out.prod.name = name;
  }
  if (has("eventType")) {
    if (!isEventType(body.eventType)) return { error: "Pick the type of event" };
    out.ev.eventType = body.eventType;
  }
  if ("status" in body) {
    if (!isEventStatus(body.status)) return { error: "That isn't an event status" };
    out.ev.status = body.status;
  }
  if ("clientType" in body) {
    if (body.clientType && !isClientType(body.clientType)) return { error: "That isn't a client type" };
    out.ev.clientType = body.clientType || null;
  }
  for (const k of ["bookedVia", "contactName", "template"] as const) if (k in body) out.ev[k] = text(body[k]);
  for (const k of ["value", "marginTarget", "capacity"] as const) if (k in body) {
    const n = num(body[k]);
    if (n === undefined || (n != null && n < 0)) return { error: `${k === "value" ? "The value" : k === "capacity" ? "Capacity" : "The margin target"} must be a number` };
    out.ev[k] = k === "capacity" && n != null ? Math.round(n) : n;
  }
  // Dates: the production's start and end are the build and the de-rig; live dates sit on the event
  const dates = { build: "buildStart", liveStart: "liveStart", liveEnd: "liveEnd", derig: "derigEnd" } as const;
  const got: Record<string, Date | null | undefined> = {};
  for (const [k, field] of Object.entries(dates)) if (field in body) got[k] = day(body[field]);
  if ("build" in got) out.prod.startDate = got.build;
  if ("derig" in got) out.prod.endDate = got.derig;
  if ("liveStart" in got) out.ev.liveStart = got.liveStart;
  if ("liveEnd" in got) out.ev.liveEnd = got.liveEnd;
  const order = [got.build, got.liveStart, got.liveEnd, got.derig].filter((d): d is Date => !!d);
  for (let i = 1; i < order.length; i++) if (order[i] < order[i - 1]) return { error: "The dates are the wrong way round: build, then live, then de-rig" };
  if ("site" in body) out.prod.venue = text(body.site);
  if ("venueId" in body) {
    const vid = body.venueId ? Number(body.venueId) : null;
    if (vid && !(await prisma.venue.count({ where: { id: vid } }))) return { error: "That venue isn't in the database" };
    out.prod.venueId = vid;
  }
  if ("clientId" in body) {
    const cid = body.clientId ? Number(body.clientId) : null;
    if (cid && !(await prisma.client.count({ where: { id: cid } }))) return { error: "That client isn't in the Hub" };
    out.prod.bdClientId = cid;
  }
  if ("eventsLeadId" in body) {
    const lid = body.eventsLeadId ? Number(body.eventsLeadId) : null;
    if (lid && !(await prisma.user.count({ where: { id: lid } }))) return { error: "That person isn't a Hub login" };
    out.ev.eventsLeadId = lid;
  }
  if ("teamRoles" in body) {
    const t = cleanTeamRoles(body.teamRoles);
    if ("error" in t) return { error: t.error };
    out.ev.teamRoles = JSON.stringify(t.data);
  }
  if ("color" in body) out.prod.color = typeof body.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : null;
  return out;
}

/** Make an event: its production row (kept out of Productions), then the event on it, with the maker and the
 *  events lead on its team. */
/** extra: where it came from (stage 1.4), set by lib/eventSources only. */
export async function createEvent(v: EventViewer, body: Record<string, unknown>, extra: { quoteId?: number; tenderId?: number; checklistFrom?: number } = {}) {
  const { checklistFrom, ...from } = extra;
  const f = await readEventForm(body, false);
  if ("error" in f) return f;
  const psg = await prisma.entity.findFirst({ where: { archived: false, OR: [{ name: "Production Solutions Group" }, { shortName: "PSG" }] }, select: { id: true } });
  const build = (f.prod.startDate as Date | null | undefined) ?? (f.ev.liveStart as Date | null | undefined) ?? new Date();
  const number = await nextEventNumber(build.getUTCFullYear());
  const team = [...new Set([v.userId, f.ev.eventsLeadId as number | null].filter((x): x is number => !!x))];
  const created = await prisma.production.create({
    data: {
      ...(f.prod as { name: string }),
      type: "Event", status: "planning", internalStatus: "pencil", entityId: psg?.id ?? null, eventOnly: true,
      team: { create: team.map(userId => ({ userId })) },
      eventRecord: { create: { ...(f.ev as { eventType: string }), ...from, number, eventsLeadId: (f.ev.eventsLeadId as number | null) ?? (v.eventsRole === "lead" ? v.userId : null), createdById: v.userId } },
    },
    select: { eventRecord: { select: { id: true, number: true } } },
  });
  // The countdown checklist (stage 1.5): the type's template, or the event it copies
  await startChecklist(created.eventRecord!.id, String(f.ev.eventType), checklistFrom);
  return { id: created.eventRecord!.id, number: created.eventRecord!.number };
}
