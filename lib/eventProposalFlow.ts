// Events stage 2.8 (19 Dec 2026, mock-ups "Proposal builder" and "Proposal, as the client sees it"): a proposal sent
// as a link, tracked (opens, time, the section and option looked at most, an alert to the team when it's opened), and
// accepted: the client picks an option and signs against the PSG Event T&Cs. Then it becomes the quote (won), the
// event (from that quote), a signed contract, and the fee payments that Finance invoices — the first one now.
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { notify } from "@/lib/clientPortal";
import { audit } from "@/lib/audit";
import { eventsRoleOf, isEventType } from "@/lib/eventsCore";
import { eventsLeadIds } from "@/lib/eventEnquiries";
import { eventFromQuote } from "@/lib/eventSources";
import { createContract, currentTerms, newCode } from "@/lib/eventContracts";
import { newNumber } from "@/lib/quoteData";
import { readSections } from "@/lib/eventProposals";
import { acceptPayments, addSeconds, cleanBeat, sectionHasContent } from "@/lib/eventProposalCore";

const ALERT_EVERY_MS = 6 * 3600 * 1000;
const MAX_VISITS = 300;
const okCode = (c: string) => /^[A-Za-z0-9_-]{20,80}$/.test(c);

/** Who hears about a proposal: its maker and the enquiry's events lead (or the events leads). */
async function teamFor(p: { createdById: number | null }) {
  return [...new Set([p.createdById, ...(p.createdById ? [] : await eventsLeadIds())].filter((x): x is number => !!x))];
}

/** Finance with Events: who raises the first fee invoice. */
async function financeIds() {
  const people = await prisma.user.findMany({ where: { role: "member" }, select: { id: true, role: true, permissions: true } });
  return people.filter(u => eventsRoleOf(u.role, u.permissions) === "finance").map(u => u.id);
}

/** The link's view of a proposal: only what the client sees (no internal notes, no costs, no enquiry). */
export async function publicProposal(code: string) {
  if (!okCode(code)) return null;
  const p = await prisma.eventProposal.findUnique({ where: { code } });
  if (!p || !["sent", "accepted", "replaced"].includes(p.status)) return null;
  if (p.status === "replaced") return { replaced: true as const, title: p.title };
  const sections = readSections(p.sections).filter(sectionHasContent);
  const caseIds = sections.flatMap(s => s.caseStudyIds), cvIds = sections.flatMap(s => s.cvIds), photoIds = sections.flatMap(s => s.images);
  const [cases, cvs, photos, terms] = await Promise.all([
    prisma.caseStudy.findMany({ where: { id: { in: caseIds }, archived: false }, select: { id: true, title: true, client: true, okToName: true, venue: true, audience: true, startDate: true, results: true } }),
    prisma.bidCv.findMany({ where: { id: { in: cvIds }, archived: false }, select: { id: true, name: true, role: true } }),
    prisma.marketingAsset.findMany({ where: { id: { in: photoIds }, kind: "photo", rights: "cleared" }, select: { id: true, title: true } }),
    currentTerms(),
  ]);
  return {
    replaced: false as const, id: p.id, title: p.title, clientName: p.clientName, venue: p.venue, eventDate: p.eventDate?.toISOString().slice(0, 10) ?? null, guests: p.guests, version: p.version,
    status: p.status, depositPercent: p.depositPercent, sections,
    lib: {
      cases: cases.map(c => ({ id: c.id, title: c.title, client: c.okToName ? c.client : null, venue: c.venue, audience: c.audience, year: c.startDate?.getUTCFullYear() ?? null, results: c.results?.slice(0, 300) ?? null })),
      cvs: cvs.map(c => ({ id: c.id, name: c.name, role: c.role, summary: null })),
      photos: photos.map(ph => ({ id: ph.id, title: ph.title, src: `/api/event-proposal/${code}/photo/${ph.id}` })),
    },
    terms: { version: p.termsVersion ?? terms.version, body: p.termsVersion && p.termsVersion !== terms.version ? null : terms.body },
    accepted: p.status === "accepted" ? { option: p.chosenOption, price: p.chosenPrice, name: p.signedName, position: p.signedPosition, at: p.acceptedAt, signature: p.signature } : null,
  };
}

/** A photo on a sent proposal: only one that's in it and still cleared. */
export async function proposalLinkPhoto(code: string, assetId: number) {
  if (!okCode(code)) return null;
  const p = await prisma.eventProposal.findUnique({ where: { code }, select: { status: true, sections: true } });
  if (!p || (p.status !== "sent" && p.status !== "accepted")) return null;
  if (!readSections(p.sections).some(s => s.images.includes(assetId))) return null;
  return prisma.marketingAsset.findFirst({ where: { id: assetId, kind: "photo", rights: "cleared" }, select: { fileKey: true, fileData: true, fileMime: true, fileName: true } });
}

/** A tracking beat. The first beat of a new visit counts as an open, and tells the team (at most every 6 hours). */
export async function recordBeat(code: string, raw: unknown) {
  if (!okCode(code)) return { error: "Not found", status: 404 } as const;
  const p = await prisma.eventProposal.findUnique({ where: { code }, select: { id: true, status: true, title: true, clientName: true, sections: true, createdById: true, alertedAt: true, openedAt: true } });
  if (!p || p.status !== "sent") return { ok: true } as const; // nothing to track once it's accepted or replaced
  const sections = readSections(p.sections);
  const beat = cleanBeat(raw, sections.map(s => s.id), sections.find(s => s.kind === "prices")?.options.map(o => o.name) ?? []);
  if (!beat) return { error: "That beat isn't right", status: 400 } as const;
  const now = new Date();
  const visit = await prisma.eventProposalView.findUnique({ where: { proposalId_visitor: { proposalId: p.id, visitor: beat.visitor } } });
  if (visit) {
    // Beats come every 15 seconds or so; never count more time than has passed since the last one
    const gap = Math.max(5, Math.round((now.getTime() - visit.lastAt.getTime()) / 1000) + 5);
    const cap = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.min(v, gap)]));
    await prisma.eventProposalView.update({ where: { id: visit.id }, data: {
      lastAt: now, seconds: visit.seconds + Math.min(beat.seconds, gap),
      sections: JSON.stringify(addSeconds(safeJson(visit.sections, {}), cap(beat.sections))),
      options: JSON.stringify(addSeconds(safeJson(visit.options, {}), cap(beat.options))),
    } });
    await prisma.eventProposal.update({ where: { id: p.id }, data: { lastOpenedAt: now } });
    return { ok: true } as const;
  }
  if ((await prisma.eventProposalView.count({ where: { proposalId: p.id } })) >= MAX_VISITS) return { ok: true } as const;
  await prisma.eventProposalView.create({ data: { proposalId: p.id, visitor: beat.visitor } }).catch(() => null); // two first beats at once: one wins
  const alert = !p.alertedAt || now.getTime() - p.alertedAt.getTime() > ALERT_EVERY_MS;
  await prisma.eventProposal.update({ where: { id: p.id }, data: { openedAt: p.openedAt ?? now, lastOpenedAt: now, ...(alert ? { alertedAt: now } : {}) } });
  if (alert) await notify(await teamFor(p), { title: `${p.clientName} ${p.openedAt ? "is looking at" : "opened"} the proposal`, body: p.title, link: `/events/proposals/${p.id}`, kind: "event_proposal_opened" });
  return { ok: true } as const;
}

/** Send: lock the proposal and make its link. (The route emails it if asked.) */
export async function markSent(id: number, userId: number, to: string, emailed: boolean) {
  const p = await prisma.eventProposal.findUnique({ where: { id } });
  if (!p) return null;
  const terms = await currentTerms();
  return prisma.eventProposal.update({ where: { id }, data: { status: "sent", code: p.code ?? newCode(), sentAt: new Date(), sentTo: to, sentById: userId, emailed: emailed || p.emailed, termsVersion: terms.version } });
}

/** A new version to change a sent one: a draft copy (v+1); the old link then says it's been replaced. */
export async function newVersion(id: number, userId: number) {
  const p = await prisma.eventProposal.findUnique({ where: { id } });
  if (!p) return { error: "Proposal not found", status: 404 } as const;
  if (p.status !== "sent" && p.status !== "declined") return { error: p.status === "accepted" ? "It's been accepted: change the event or send a contract variation" : "Change the draft as it is", status: 409 } as const;
  const top = await prisma.eventProposal.aggregate({ where: p.enquiryId ? { enquiryId: p.enquiryId } : { id }, _max: { version: true } });
  const row = await prisma.eventProposal.create({ data: {
    enquiryId: p.enquiryId, quoteId: p.quoteId, title: p.title, clientName: p.clientName, venue: p.venue, eventDate: p.eventDate, guests: p.guests,
    version: (top._max.version ?? p.version) + 1, sections: p.sections, depositPercent: p.depositPercent, createdById: userId,
  } });
  await prisma.eventProposal.update({ where: { id }, data: { status: "replaced", replacedById: row.id } });
  return { row } as const;
}

/** The client accepts and signs. Then: the quote is won, the event is set up from it, the contract is on record as
 *  signed, the fee payments are set (the first due now) and Finance are told to raise the first invoice. */
export async function acceptProposal(code: string, b: Record<string, unknown>, ip: string) {
  if (!okCode(code)) return { error: "This link isn't working", status: 404 } as const;
  const p = await prisma.eventProposal.findUnique({ where: { code } });
  if (!p || p.status !== "sent") return { error: p?.status === "accepted" ? "This proposal has already been accepted" : "This link isn't working any more", status: p?.status === "accepted" ? 409 : 404 } as const;
  const option = readSections(p.sections).find(s => s.kind === "prices")?.options.find(o => o.name === b.option);
  if (!option) return { error: "Choose an option", status: 400 } as const;
  if (option.price == null) return { error: "That option has no price yet: ask us to send it again", status: 409 } as const;
  if (b.agree !== true) return { error: "Tick to say you've read the T&Cs and agree", status: 400 } as const;
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
  if (name.length < 2) return { error: "Type your full name", status: 400 } as const;
  const email = typeof b.email === "string" ? b.email.trim().slice(0, 200) : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address doesn't look right", status: 400 } as const;
  const sig = typeof b.signature === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.signature) && b.signature.length < 400_000 ? b.signature : null;
  if (!sig) return { error: "Sign in the box", status: 400 } as const;
  const position = typeof b.position === "string" ? b.position.trim().slice(0, 120) || null : null;
  const now = new Date();
  const done = await prisma.eventProposal.updateMany({ where: { id: p.id, status: "sent" }, data: {
    status: "accepted", chosenOption: option.name, chosenPrice: option.price, acceptedAt: now, signedName: name, signedPosition: position, signedEmail: email || null, signature: sig, signedIp: ip.slice(0, 64) || null,
  } });
  if (!done.count) return { error: "This proposal has already been accepted", status: 409 } as const;

  const team = await teamFor(p);
  const problems: string[] = [];
  // 1. The quote: the enquiry's draft (or a new one), won, with the chosen option as its line if it has none
  let quoteId = p.quoteId;
  const line = { section: "Event management", description: `${option.name}: ${option.items.join("; ")}`.slice(0, 1000), quantity: 1, unitCost: 0, unitPrice: option.price, sortOrder: 0 };
  const q = quoteId ? await prisma.quote.findUnique({ where: { id: quoteId }, select: { id: true, status: true, _count: { select: { lines: { where: { leaveOut: false } } } } } }) : null;
  if (q) {
    await prisma.quote.update({ where: { id: q.id }, data: { status: "accepted", decidedAt: now, sentAt: p.sentAt ?? now, ...(q._count.lines ? {} : { lines: { create: line } }) } });
  } else {
    for (let i = 0; i < 4 && !quoteId; i++) {
      try {
        quoteId = (await prisma.quote.create({ data: { number: await newNumber("Q", "events"), title: p.title, jobType: "events", status: "accepted", sentAt: p.sentAt ?? now, decidedAt: now, createdById: p.createdById, lines: { create: line } } })).id;
      } catch (e) { if (!(e instanceof Error && /Unique constraint/i.test(e.message))) throw e; }
    }
    if (quoteId) await prisma.eventProposal.update({ where: { id: p.id }, data: { quoteId } });
  }
  // 2. The event, from the won quote, set up as the proposal's maker
  let eventId: number | null = null;
  const maker = p.createdById ? await prisma.user.findUnique({ where: { id: p.createdById }, select: { id: true, role: true, permissions: true } }) : null;
  const enquiry = p.enquiryId ? await prisma.eventEnquiry.findUnique({ where: { id: p.enquiryId }, select: { eventType: true, eventRecordId: true } }) : null;
  if (quoteId && maker && !enquiry?.eventRecordId) {
    const r = eventsRoleOf(maker.role, maker.permissions);
    const made = await eventFromQuote({ userId: maker.id, role: maker.role, permissions: maker.permissions, eventsRole: r === "crew" || !r ? "lead" : r }, quoteId, {
      name: p.title, eventType: isEventType(enquiry?.eventType) ? enquiry!.eventType : "private", contactName: name,
      ...(p.eventDate ? { liveStart: p.eventDate.toISOString().slice(0, 10), liveEnd: p.eventDate.toISOString().slice(0, 10) } : {}),
      ...(p.guests ? { capacity: p.guests } : {}), ...(p.venue ? { site: p.venue } : {}),
      ...(r === "lead" ? { eventsLeadId: maker.id } : {}),
    });
    if ("error" in made) problems.push(`The event couldn't be set up (${made.error}): set it up from the won quote`);
    else eventId = made.id;
  } else if (enquiry?.eventRecordId) eventId = enquiry.eventRecordId;
  else problems.push("The event couldn't be set up: set it up from the won quote");
  // 3. The fee and its payments; 4. the contract, signed on the proposal
  if (eventId) {
    const ev = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { productionId: true, feeType: true } });
    if (ev && !ev.feeType && !(await prisma.feeStage.count({ where: { productionId: ev.productionId, kind: "event" } }))) {
      await prisma.eventRecord.update({ where: { id: eventId }, data: { feeType: "set", fee: option.price } });
      await prisma.feeStage.createMany({ data: acceptPayments(option.price, p.depositPercent, p.eventDate, now).map((s, i) => ({ productionId: ev.productionId, kind: "event", label: s.label, amount: s.amount, dueDate: s.dueDate, sortOrder: i })) });
    }
    if (maker) {
      const c = await createContract(eventId, maker.id, { kind: "contract" });
      if ("row" in c && c.row) await prisma.eventContract.update({ where: { id: c.row.id }, data: { status: "signed", partyName: p.clientName, partySignedName: name, partyPosition: position, partySignature: sig, partySignedAt: now, partySignedIp: ip.slice(0, 64) || null, sentAt: p.sentAt, sentTo: p.sentTo } });
    }
    await prisma.eventProposal.update({ where: { id: p.id }, data: { eventRecordId: eventId } });
    if (p.enquiryId) await prisma.eventEnquiry.update({ where: { id: p.enquiryId }, data: { eventRecordId: eventId } });
  }
  await notify(team, { title: `${p.clientName} accepted the proposal: ${option.name}`, body: `${p.title}. Signed by ${name}${position ? `, ${position}` : ""}.${problems.length ? ` ${problems.join(". ")}.` : eventId ? " The event is set up." : ""}`, link: eventId ? `/events/${eventId}` : `/events/proposals/${p.id}`, kind: "event_proposal_accepted" });
  if (eventId) {
    const fin = await financeIds();
    if (fin.length) await notify(fin, { title: `Raise the first fee invoice: ${p.title}`, body: `${p.clientName} accepted ${option.name} (£${option.price.toLocaleString("en-GB")} before VAT). The first payment is due now.`, link: "/finance?tab=pmfees", kind: "event_fee_to_invoice" });
  }
  const prod = eventId ? await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { productionId: true } }) : null;
  if (prod) await audit({ area: "productions", action: "event proposal accepted", targetType: "production", targetId: prod.productionId, productionId: prod.productionId, label: `${p.title}: ${option.name} by ${name}` });
  return { ok: true, eventId } as const;
}
