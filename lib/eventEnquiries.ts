// Events stage 2.6 (19 Dec 2026, mock-up "Enquiries and venue holds"): enquiries from the PSG website's form (Events
// option) or the team, each landing with a draft events quote; venue holds with a reminder before they end.
import { prisma } from "@/lib/prisma";
import { newNumber } from "@/lib/quoteData";
import { notify } from "@/lib/clientPortal";
import { londonToday } from "@/lib/today";
import { enquiryLine, enquiryStatus, eventsRoleOf, holdEnds, HOLD_REMIND_DAYS, type EnquiryInput } from "@/lib/eventsCore";

/** The events lead, PMs and directors take enquiries and hold venues; Finance look. */
export const canEditEnquiries = (r: string | null) => r === "lead" || r === "pm" || r === "director";

/** Everyone whose events role is the events lead (and admins, as directors, only if there's no lead). */
export async function eventsLeadIds() {
  const people = await prisma.user.findMany({ where: { role: { in: ["member", "admin"] } }, select: { id: true, role: true, permissions: true } });
  const leads = people.filter(u => u.role === "member" && eventsRoleOf(u.role, u.permissions) === "lead").map(u => u.id);
  return leads.length ? leads : people.filter(u => u.role === "admin").map(u => u.id);
}

/** A new enquiry and its draft quote. The website's arrive New and tell the events leads. */
export async function createEnquiry(e: EnquiryInput, o: { source: "website" | "team"; leadId?: number | null; userId?: number | null }) {
  const title = `${enquiryLine(e)} · ${e.organisation ?? e.name}`.slice(0, 190);
  const notes = [
    `${o.source === "website" ? "Website enquiry" : "Enquiry"} from ${e.name}${e.organisation ? `, ${e.organisation}` : ""}`,
    [e.email, e.phone].filter(Boolean).join(" · ") || null,
    e.eventDate ? `Date: ${e.eventDate}` : e.whenText ? `When: ${e.whenText}` : null,
    e.message,
  ].filter(Boolean).join("\n");
  let quoteId: number | null = null;
  for (let attempt = 0; attempt < 3 && quoteId == null; attempt++) {
    try {
      quoteId = (await prisma.quote.create({ data: { number: await newNumber("Q"), title, jobType: "events", status: "draft", internalNotes: notes.slice(0, 6000), createdById: o.userId ?? null }, select: { id: true } })).id;
    } catch (err) {
      if (!(err instanceof Error && /Unique constraint/i.test(err.message)) || attempt === 2) throw err;
    }
  }
  const row = await prisma.eventEnquiry.create({
    data: { ...e, eventDate: e.eventDate ? new Date(`${e.eventDate}T12:00:00Z`) : null, source: o.source, leadId: o.leadId ?? null, quoteId, createdById: o.userId ?? null, seenAt: o.source === "team" ? new Date() : null },
  });
  if (o.source === "website") {
    await notify(await eventsLeadIds(), { title: `New events enquiry: ${e.organisation ?? e.name}`.slice(0, 160), body: `${enquiryLine(e)}${e.whenText || e.eventDate ? ` · ${e.whenText ?? e.eventDate}` : ""}`, link: "/events/enquiries" }).catch(() => null);
  }
  return row;
}

const whenOf = (e: { eventDate: Date | null; whenText: string | null }) =>
  e.eventDate ? e.eventDate.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "Europe/London" }) : e.whenText;

export async function enquiriesJson() {
  const [rows, holds] = await Promise.all([
    prisma.eventEnquiry.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.eventVenueHold.findMany({ where: { OR: [{ status: { not: "released" } }, { updatedAt: { gte: new Date(Date.now() - 30 * 864e5) } }] }, orderBy: [{ expiresAt: "asc" }, { id: "asc" }] }),
  ]);
  const quotes = new Map((await prisma.quote.findMany({ where: { id: { in: rows.map(r => r.quoteId).filter((x): x is number => x != null) } }, select: { id: true, number: true, status: true } })).map(q => [q.id, q]));
  const today = londonToday();
  const enquiries = rows.map(r => {
    const q = r.quoteId ? quotes.get(r.quoteId) ?? null : null;
    return {
      id: r.id, source: r.source, name: r.name, organisation: r.organisation, email: r.email, phone: r.phone, eventType: r.eventType, guests: r.guests, message: r.message,
      eventDate: r.eventDate?.toISOString().slice(0, 10) ?? null, whenText: r.whenText, when: whenOf(r), line: enquiryLine(r),
      quote: q ? { id: q.id, number: q.number, status: q.status, link: `/bd/quotes/${q.id}` } : null, eventRecordId: r.eventRecordId,
      status: enquiryStatus(r, q), open: !r.closedAt && !r.eventRecordId && q?.status !== "accepted" && q?.status !== "declined", createdAt: r.createdAt,
    };
  });
  return {
    enquiries,
    holds: holds.map(h => ({ id: h.id, venueId: h.venueId, venueName: h.venueName, forWhat: h.forWhat, enquiryId: h.enquiryId, eventRecordId: h.eventRecordId, heldDate: h.heldDate?.toISOString().slice(0, 10) ?? null, expiresAt: h.expiresAt?.toISOString().slice(0, 10) ?? null, status: h.status, notes: h.notes, ends: holdEnds({ status: h.status, expiresAt: h.expiresAt?.toISOString() ?? null }, today) })),
    counts: { open: enquiries.filter(e => e.open).length, fresh: enquiries.filter(e => e.status.label === "New").length, endingSoon: holds.filter(h => h.status === "held" && h.expiresAt && holdEnds({ status: "held", expiresAt: h.expiresAt.toISOString() }, today).days! <= HOLD_REMIND_DAYS).length },
  };
}

/** Daily: a reminder to whoever made a hold, and the events leads, once, when it ends within HOLD_REMIND_DAYS. */
export async function remindHolds(now = new Date()) {
  const today = londonToday(now);
  const soon = new Date(Date.parse(`${today}T23:59:59Z`) + HOLD_REMIND_DAYS * 864e5);
  const due = await prisma.eventVenueHold.findMany({ where: { status: "held", remindedAt: null, expiresAt: { not: null, lte: soon } } });
  if (!due.length) return 0;
  const leads = await eventsLeadIds();
  for (const h of due) {
    const ends = holdEnds({ status: "held", expiresAt: h.expiresAt!.toISOString() }, today);
    await notify([h.createdById, ...leads], { kind: "event_hold_expiring", title: `Venue hold ${ends.days! < 0 ? "has ended" : "ends soon"}: ${h.venueName}`.slice(0, 160), body: `${h.forWhat} · ${ends.label}. Confirm it or release it.`, link: "/events/enquiries" }).catch(() => null);
    await prisma.eventVenueHold.update({ where: { id: h.id }, data: { remindedAt: now } });
  }
  return due.length;
}
