// Events stage 1.4 (19 Dec 2026): events made from somewhere — a won Events quote ("New from a won quote"),
// a won tender, or a copy of another event (mock-up: bring across suppliers, budget, site plans, contacts,
// checklist and templates; leave behind bookings, POs, funds, guests and invoices).
import { prisma } from "@/lib/prisma";
import { quoteTotals } from "@/lib/quotes";
import { createEvent, type EventViewer } from "@/lib/events";
import { audit } from "@/lib/audit";

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);

/** Won quotes (Events type) and won tenders not yet made into an event, for the pickers. */
export async function eventSources() {
  const [quotes, tenders, used] = await Promise.all([
    prisma.quote.findMany({
      where: { status: "accepted", jobType: "events" },
      select: { id: true, number: true, title: true, decidedAt: true, vatRate: true, client: { select: { id: true, name: true } }, lines: { select: { quantity: true, unitCost: true, unitPrice: true, leaveOut: true } } },
      orderBy: { decidedAt: "desc" }, take: 100,
    }),
    prisma.tender.findMany({ where: { outcome: "won" }, select: { id: true, title: true, buyer: true, value: true, resultAt: true, contractStart: true }, orderBy: { resultAt: "desc" }, take: 100 }),
    prisma.eventRecord.findMany({ where: { OR: [{ quoteId: { not: null } }, { tenderId: { not: null } }] }, select: { quoteId: true, tenderId: true } }),
  ]);
  const usedQ = new Set(used.map(u => u.quoteId)), usedT = new Set(used.map(u => u.tenderId));
  return {
    quotes: quotes.filter(q => !usedQ.has(q.id)).map(({ lines, vatRate, ...q }) => ({ ...q, value: quoteTotals(lines, vatRate).net })),
    tenders: tenders.filter(t => !usedT.has(t.id)),
  };
}

type Made = { id: number; number: string | null } | { error: string; status?: number };

/** An event from a won Events quote: its client and value, confirmed, and a budget line per quote section
 *  at its cost (the budget's allocation "from the won quote", mock-up). */
export async function eventFromQuote(v: EventViewer, quoteId: number, body: Record<string, unknown>): Promise<Made> {
  const q = await prisma.quote.findUnique({ where: { id: quoteId }, include: { lines: { orderBy: { sortOrder: "asc" } } } });
  if (!q || q.status !== "accepted") return { error: "That quote isn't a won quote", status: 400 };
  if (await prisma.eventRecord.count({ where: { quoteId } })) return { error: `An event has already been made from ${q.number}`, status: 409 };
  const t = quoteTotals(q.lines, q.vatRate);
  const made = await createEvent(v, { name: q.title, status: "confirmed", value: t.net, ...(q.clientId ? { clientId: q.clientId } : {}), ...body }, { quoteId });
  if ("error" in made) return made;
  const sections = new Map<string, number>();
  for (const l of q.lines) if (!l.leaveOut) sections.set(l.section?.trim() || "General", (sections.get(l.section?.trim() || "General") ?? 0) + l.quantity * l.unitCost);
  const ev = await prisma.eventRecord.findUnique({ where: { id: made.id }, select: { productionId: true } });
  if (ev && sections.size) {
    // (a section with no cost, such as an accepted proposal's fee line, makes no budget line)
    await prisma.budgetLine.createMany({ data: [...sections].filter(([, cost]) => cost > 0).map(([dept, cost]) => ({ productionId: ev.productionId, department: dept, description: `From quote ${q.number}`, budgeted: Math.round(cost * 100) / 100 })) });
  }
  return made;
}

/** An event from a won tender: its title, value and contract dates (as the live dates), the buyer as contact. */
export async function eventFromTender(v: EventViewer, tenderId: number, body: Record<string, unknown>): Promise<Made> {
  const t = await prisma.tender.findUnique({ where: { id: tenderId }, select: { id: true, title: true, buyer: true, value: true, outcome: true, contractStart: true, contractEnd: true } });
  if (!t || t.outcome !== "won") return { error: "That tender isn't won", status: 400 };
  if (await prisma.eventRecord.count({ where: { tenderId } })) return { error: "An event has already been made from that tender", status: 409 };
  return createEvent(v, {
    name: t.title, status: "confirmed", value: t.value, contactName: t.buyer, bookedVia: "Tender",
    liveStart: day(t.contractStart), liveEnd: day(t.contractEnd), ...body,
  }, { tenderId });
}

/** Copy an event to new dates: its details, budget lines (no spend), contacts, site plans, team rows and checklist (nothing ticked). */
export async function copyEvent(v: EventViewer, fromId: number, body: Record<string, unknown>): Promise<Made> {
  const src = await prisma.eventRecord.findUnique({
    where: { id: fromId },
    include: { production: { select: { id: true, name: true, venue: true, venueId: true, bdClientId: true, color: true,
      budgetLines: { select: { department: true, description: true, nominalCode: true, budgeted: true, notes: true } },
      contacts: { select: { section: true, sortOrder: true, name: true, company: true, role: true, phone: true, email: true, notes: true } },
      productionDocuments: { where: { fileKey: null }, select: { name: true, mime: true, data: true, folder: true } } } } },
  });
  if (!src) return { error: "Not found", status: 404 };
  const p = src.production;
  const made = await createEvent(v, {
    name: typeof body.name === "string" && body.name.trim() ? body.name : `${p.name} (copy)`,
    eventType: src.eventType, status: "pencilled", clientType: src.clientType, bookedVia: src.bookedVia, contactName: src.contactName,
    template: src.template, value: src.value, marginTarget: src.marginTarget, capacity: src.capacity,
    site: p.venue, venueId: p.venueId, clientId: p.bdClientId, color: p.color,
    buildStart: body.buildStart, liveStart: body.liveStart, liveEnd: body.liveEnd, derigEnd: body.derigEnd,
    eventsLeadId: body.eventsLeadId ?? src.eventsLeadId,
  }, { checklistFrom: src.id });
  if ("error" in made) return made;
  const ev = await prisma.eventRecord.findUnique({ where: { id: made.id }, select: { productionId: true } });
  if (!ev) return made;
  const pid = ev.productionId;
  // Team rows come across with nobody booked yet (people and numbers are for the new dates)
  const rows = src.teamRoles ? (JSON.parse(src.teamRoles) as { role: string; needed?: number | null }[]).map(r => ({ role: r.role, status: "tbc", ...(r.needed !== undefined ? { needed: r.needed ?? null, booked: null } : {}) })) : null;
  // Site plans: documents in a folder or with a name that says site, plan, CAD or drawing (kept in the
  // database; ones stored as files stay with the first event, to be added again)
  const plans = p.productionDocuments.filter(d => /site|plan|cad|drawing|map/i.test(`${d.folder} ${d.name}`));
  await prisma.$transaction([
    prisma.eventRecord.update({ where: { id: made.id }, data: { copiedFromId: src.id, sections: src.sections, ...(rows ? { teamRoles: JSON.stringify(rows) } : {}) } }),
    prisma.budgetLine.createMany({ data: p.budgetLines.map(b => ({ ...b, productionId: pid })) }),
    prisma.productionContact.createMany({ data: p.contacts.map(c => ({ ...c, productionId: pid })) }),
    prisma.productionDocument.createMany({ data: plans.map(d => ({ ...d, productionId: pid })) }),
  ]);
  await audit({ area: "productions", action: "event copied", targetType: "production", targetId: pid, productionId: pid, label: `${p.name} → copy` });
  return made;
}
