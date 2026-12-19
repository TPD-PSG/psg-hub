// Events stage 4.2 (19 Dec 2026): the client view. Client logins (role "client") at the event's client company see
// it, as TWS clients see their builds; anyone else let in by email on the event (a venue or planner) sees it too.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { datesLine } from "@/lib/eventsCore";
import { fundStatement, fundTotals, gbp } from "@/lib/eventFundsCore";
import { clientFund, itemShow, keyDates, savedDates, ITEM_KINDS, type ItemKind } from "@/lib/eventClientCore";
import { saveFile } from "@/lib/storage";

export type EventClient = { userId: number; name: string; email: string; clientId: number | null; clientName: string | null };

/** The signed-in client login, or why not. */
export async function eventClientViewer(): Promise<EventClient | { error: NextResponse }> {
  const id = Number(((await auth())?.user as { id?: string } | undefined)?.id);
  if (!id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = await prisma.user.findUnique({ where: { id }, select: { name: true, email: true, role: true, deactivatedAt: true, client: { select: { id: true, name: true } } } });
  if (u?.role !== "client" || u.deactivatedAt) return { error: NextResponse.json({ error: "This page is for client logins" }, { status: 403 }) };
  return { userId: id, name: u.name, email: u.email.toLowerCase(), clientId: u.client?.id ?? null, clientName: u.client?.name ?? null };
}

/** Which events this client login sees: its company's, and any it's been let into by email. Never cancelled ones. */
export function clientEventWhere(c: EventClient) {
  return { status: { not: "cancelled" }, OR: [...(c.clientId ? [{ production: { bdClientId: c.clientId } }] : []), { clientAccess: { some: { email: c.email } } }] };
}
export async function clientEvent(c: EventClient, id: string | number) {
  const eid = Number(id);
  if (!Number.isInteger(eid)) return null;
  return prisma.eventRecord.findFirst({ where: { id: eid, ...clientEventWhere(c) }, select: { id: true, productionId: true, eventsLeadId: true } });
}

/** Client logins who see this event (to tell them about something new). */
export async function clientUserIds(eventId: number) {
  const e = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { production: { select: { bdClientId: true } }, clientAccess: { select: { email: true } } } });
  if (!e) return [];
  const users = await prisma.user.findMany({ where: { role: "client", deactivatedAt: null, OR: [...(e.production.bdClientId ? [{ clientId: e.production.bdClientId }] : []), ...(e.clientAccess.length ? [{ email: { in: e.clientAccess.map(a => a.email) } }] : [])] }, select: { id: true } });
  return users.map(u => u.id);
}
/** The events lead and the event's PSG team (to tell them the client has done something). */
export async function eventTeamIds(eventId: number) {
  const e = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { eventsLeadId: true, production: { select: { team: { select: { userId: true, user: { select: { role: true } } } } } } } });
  if (!e) return [];
  return [...new Set([...(e.eventsLeadId ? [e.eventsLeadId] : []), ...e.production.team.filter(t => !["crew", "freelancer", "client", "designer"].includes(t.user.role)).map(t => t.userId)])];
}

export async function saveItemFile(f: { name: string; mime: string; buffer: Buffer }) {
  const saved = await saveFile("event-client", f.name, f.buffer, f.mime);
  return { fileName: f.name, fileMime: f.mime, fileKey: saved.key, fileData: saved.base64 ?? "" };
}

const itemJson = (i: { id: number; title: string; kind: string; note: string | null; fileName: string | null; status: string; decidedAt: Date | null; decidedBy: string | null; comment: string | null; createdAt: Date }) =>
  ({ id: i.id, title: i.title, kind: i.kind, kindLabel: ITEM_KINDS[i.kind as ItemKind] ?? "Sign off", note: i.note, fileName: i.fileName, status: i.status, decidedAt: i.decidedAt, decidedBy: i.decidedBy, comment: i.comment, createdAt: i.createdAt, show: itemShow(i) });

/** One event as the client sees it. */
export async function clientEventJson(eventId: number) {
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: {
      id: true, liveStart: true, liveEnd: true, clientDates: true, fundLimit: true, eventsLeadId: true,
      production: { select: { name: true, startDate: true, endDate: true, venue: true, venueRef: { select: { name: true, city: true } }, bdClient: { select: { name: true } } } },
      licences: { select: { what: true, dateKind: true, date: true } },
      clientItems: { orderBy: { createdAt: "desc" } },
      clientMsgs: { orderBy: { createdAt: "asc" }, take: 200 },
      fundCalls: true,
      fundPayments: { include: { files: { select: { id: true, kind: true, name: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!e) return null;
  const lead = e.eventsLeadId ? await prisma.user.findUnique({ where: { id: e.eventsLeadId }, select: { name: true } }) : null;
  const pays = e.fundPayments.filter(p => p.status !== "rejected");
  const t = fundTotals(e.fundCalls, pays);
  const hasFund = e.fundCalls.length > 0 || pays.length > 0;
  return {
    id: e.id, name: e.production.name, client: e.production.bdClient?.name ?? null,
    where: e.production.venueRef ? [e.production.venueRef.name, e.production.venueRef.city].filter(Boolean).join(", ") : e.production.venue,
    dates: datesLine(e.production.startDate, e.liveStart, e.liveEnd, e.production.endDate), lead: lead?.name ?? null,
    items: e.clientItems.map(itemJson),
    keyDates: keyDates({ build: e.production.startDate, liveStart: e.liveStart, derig: e.production.endDate }, savedDates(e.clientDates), e.licences),
    fund: hasFund ? {
      ...clientFund(t), limit: e.fundLimit ?? 1000,
      waiting: pays.filter(p => p.status === "client").map(p => ({ id: p.id, payee: p.payee, what: p.what, reference: p.reference, amount: p.amount, label: `${p.payee} invoice · ${gbp(p.amount)}`, files: p.files })),
      statement: fundStatement(e.fundCalls, pays).map(s => ({ ...s, files: s.paymentId ? pays.find(p => p.id === s.paymentId)?.files ?? [] : [] })),
      calls: e.fundCalls.filter(c => c.status !== "draft").map(c => ({ id: c.id, label: c.label, amount: c.amount, status: c.status, dueKind: c.dueKind, dueDate: c.dueDate, receivedAt: c.receivedAt })),
    } : null,
    messages: e.clientMsgs.map(m => ({ id: m.id, fromClient: m.fromClient, name: m.name, body: m.body, at: m.createdAt })),
  };
}

/** The event's Client view section for the team: who can log in, what's shared, key dates, messages. */
export async function staffClientJson(eventId: number) {
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: { clientDates: true, production: { select: { bdClientId: true, bdClient: { select: { id: true, name: true } } } }, clientAccess: { orderBy: { createdAt: "asc" } }, clientItems: { orderBy: { createdAt: "desc" } }, clientMsgs: { orderBy: { createdAt: "asc" }, take: 200 } },
  });
  if (!e) return null;
  const company = e.production.bdClientId ? await prisma.user.findMany({ where: { role: "client", clientId: e.production.bdClientId, deactivatedAt: null }, select: { id: true, name: true, email: true } }) : [];
  const emails = e.clientAccess.map(a => a.email);
  const [withLogin, invited] = await Promise.all([
    emails.length ? prisma.user.findMany({ where: { email: { in: emails } }, select: { email: true, role: true } }) : [],
    emails.length ? prisma.userInvite.findMany({ where: { email: { in: emails }, usedAt: null, expiresAt: { gt: new Date() } }, select: { email: true } }) : [],
  ]);
  return {
    client: e.production.bdClient,
    companyLogins: company.map(u => ({ id: u.id, name: u.name, email: u.email })),
    access: e.clientAccess.map(a => {
      const u = withLogin.find(x => x.email.toLowerCase() === a.email);
      return { id: a.id, name: a.name, email: a.email, kind: a.kind, state: u ? (u.role === "client" ? "login" : "staff") : invited.some(i => i.email.toLowerCase() === a.email) ? "invited" : "none" };
    }),
    items: e.clientItems.map(itemJson),
    customDates: savedDates(e.clientDates),
    messages: e.clientMsgs.map(m => ({ id: m.id, fromClient: m.fromClient, name: m.name, body: m.body, at: m.createdAt })),
  };
}

/** For the client portal's other pages: an "Events" link when this login has events to see. */
export async function clientEventsLink(userId: number) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true, clientId: true } });
  if (u?.role !== "client") return [];
  const c: EventClient = { userId, name: "", email: u.email.toLowerCase(), clientId: u.clientId, clientName: null };
  return (await prisma.eventRecord.count({ where: clientEventWhere(c) })) ? [{ href: "/my-events", label: "Events" }] : [];
}
