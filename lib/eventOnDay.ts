// Events stage 3.1 (19 Dec 2026, mock-up "On the day"): run sheets per day, radio channels and site contacts.
// Edit: the events lead, PMs and directors. See: whoever has "Run sheets and on the day" (crew see Ready sheets).
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { type EventsRole } from "@/lib/eventsCore";
import { eventDayList } from "@/lib/eventSites";
import { eventPhoneCrew } from "@/lib/eventPhones";
import { typeChase, typeParts, type Act, type Artwork, type Channel, type Cue, type RunRow, type SiteContact } from "@/lib/eventOnDayCore";

export const canEditOnDay = (r: EventsRole | null) => r === "lead" || r === "pm" || r === "director";

export async function onDayJson(eventId: number, role: EventsRole | null) {
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: { eventType: true, lineup: true, cues: true, artwork: true, liveStart: true, liveEnd: true, radioChannels: true, siteContacts: true, productionId: true, production: { select: { name: true, startDate: true, endDate: true } }, runSheets: { orderBy: { day: "asc" } } },
  });
  if (!e) return null;
  const crew = role === "crew";
  const contacts = await prisma.productionContact.findMany({ where: { productionId: e.productionId }, orderBy: [{ section: "asc" }, { sortOrder: "asc" }], select: { id: true, section: true, name: true, company: true, role: true, phone: true, email: true } });
  const site = safeJson<SiteContact[]>(e.siteContacts ?? "[]", []);
  // Stage 3.6: a roadshow's days are its dates, named by site
  const days = await eventDayList({ id: eventId, liveStart: e.liveStart, liveEnd: e.liveEnd, production: e.production });
  const sheets = e.runSheets.filter(r => !crew || r.status === "ready").map(r => ({ id: r.id, day: r.day, status: r.status, notes: r.notes, rows: safeJson<RunRow[]>(r.rows, []), publishedAt: r.publishedAt, updatedAt: r.updatedAt, sentCount: r.sentCount, changedSinceSent: !!r.publishedAt && (r.sentRows !== r.rows || (r.sentNotes ?? null) !== (r.notes ?? null)) }));
  // Days outside the event's dates that have a sheet still show (e.g. after the dates moved)
  for (const sh of sheets) if (!days.some(d => d.day === sh.day)) days.push({ day: sh.day, phase: "Event" });
  days.sort((a, b) => a.day.localeCompare(b.day));
  return {
    event: e.production.name,
    days: crew ? days.filter(d => sheets.some(s => s.day === d.day)) : days,
    sheets,
    channels: safeJson<Channel[]>(e.radioChannels ?? "[]", []),
    siteContacts: site.map(sc => { const c = contacts.find(x => x.id === sc.contactId); return c ? { ...sc, name: c.name, role: c.role, company: c.company, phone: c.phone, email: crew ? null : c.email } : null; }).filter(Boolean),
    contacts: crew ? [] : contacts,
    canEdit: canEditOnDay(role),
    // Stage 3.2: who a send reaches
    phones: crew ? null : await eventPhoneCrew(e.productionId).then(c => ({ crew: c.length, withApp: c.filter(x => x.userId).length })),
    // Stage 3.1b: by event type
    type: { key: e.eventType, ...typeParts(e.eventType) },
    lineup: safeJson<Act[]>(e.lineup ?? "[]", []),
    cues: safeJson<Cue[]>(e.cues ?? "[]", []),
    artwork: safeJson<Artwork[]>(e.artwork ?? "[]", []),
    chase: typeChase(safeJson<Act[]>(e.lineup ?? "[]", []), safeJson<Artwork[]>(e.artwork ?? "[]", [])),
  };
}
