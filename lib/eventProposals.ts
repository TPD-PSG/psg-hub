// Events stage 2.7 (19 Dec 2026, mock-up "Proposal builder"): proposals built from an enquiry; the library shared with
// Tenders (case studies, CVs) and the marketing photo library (cleared photos only), read for the events team.
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { typeLabel } from "@/lib/eventsCore";
import { cleanSections, proposalGaps, sectionChip, starterSections, trackingSummary, type Section } from "@/lib/eventProposalCore";

export { canEditEnquiries as canEditProposals } from "@/lib/eventEnquiries";

const PHOTO_WHERE = { kind: "photo", rights: "cleared", fileMime: { startsWith: "image/" } } as const;

export async function createProposal(enquiryId: number, userId: number) {
  const e = await prisma.eventEnquiry.findUnique({ where: { id: enquiryId } });
  if (!e) return { error: "That enquiry wasn't found", status: 404 } as const;
  const [me, version] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    prisma.eventProposal.count({ where: { enquiryId } }),
  ]);
  const who = e.organisation ?? e.name;
  const year = e.eventDate?.getUTCFullYear() ?? (e.whenText?.match(/20\d\d/)?.[0] ?? "");
  const row = await prisma.eventProposal.create({
    data: {
      enquiryId, quoteId: e.quoteId, title: `${who} ${e.eventType ? typeLabel(e.eventType) : "event"}${year ? ` ${year}` : ""}`.slice(0, 160), clientName: who,
      eventDate: e.eventDate, guests: e.guests, version: version + 1, createdById: userId,
      sections: JSON.stringify(starterSections({ venue: null, leadName: me?.name ?? null })),
    },
  });
  await prisma.eventEnquiry.update({ where: { id: e.id }, data: { seenAt: e.seenAt ?? new Date() } });
  return { row } as const;
}

export const readSections = (raw: string): Section[] => {
  const c = cleanSections(safeJson<unknown>(raw, []));
  return "sections" in c ? c.sections : [];
};

export async function proposalJson(id: number) {
  const p = await prisma.eventProposal.findUnique({ where: { id } });
  if (!p) return null;
  const sections = readSections(p.sections);
  const enquiry = p.enquiryId ? await prisma.eventEnquiry.findUnique({ where: { id: p.enquiryId }, select: { id: true, name: true, organisation: true, email: true, eventType: true, guests: true, whenText: true, eventDate: true, message: true } }) : null;
  const visits = p.status === "draft" ? [] : await prisma.eventProposalView.findMany({ where: { proposalId: p.id }, select: { seconds: true, sections: true, options: true } });
  const quote = p.quoteId ? await prisma.quote.findUnique({ where: { id: p.quoteId }, select: { number: true } }) : null;
  return {
    id: p.id, title: p.title, clientName: p.clientName, venue: p.venue, eventDate: p.eventDate?.toISOString().slice(0, 10) ?? null, guests: p.guests, version: p.version, status: p.status,
    quoteId: p.quoteId, quoteNumber: quote?.number ?? null, enquiry, sections: sections.map(x => ({ ...x, chip: sectionChip(x) })), gaps: proposalGaps(sections), updatedAt: p.updatedAt,
    // Stage 2.8
    depositPercent: p.depositPercent, link: p.code && p.status !== "draft" ? `/event-proposal/${p.code}` : null, sentAt: p.sentAt, sentTo: p.sentTo, emailed: p.emailed,
    openedAt: p.openedAt, lastOpenedAt: p.lastOpenedAt, replacedById: p.replacedById, eventRecordId: p.eventRecordId,
    accepted: p.acceptedAt ? { option: p.chosenOption, price: p.chosenPrice, at: p.acceptedAt, name: p.signedName, position: p.signedPosition } : null,
    tracking: trackingSummary(visits.map(v => ({ seconds: v.seconds, sections: safeJson<Record<string, number>>(v.sections, {}), options: safeJson<Record<string, number>>(v.options, {}) })), sections),
  };
}

export async function proposalsList() {
  const rows = await prisma.eventProposal.findMany({ orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, title: true, clientName: true, eventDate: true, version: true, status: true, enquiryId: true, updatedAt: true } });
  return rows.map(r => ({ ...r, eventDate: r.eventDate?.toISOString().slice(0, 10) ?? null }));
}

/** The library shared with Tenders, and cleared photos from Marketing. */
export async function proposalLibrary() {
  const [cases, cvs, photos] = await Promise.all([
    prisma.caseStudy.findMany({ where: { archived: false }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, title: true, client: true, okToName: true, venue: true, audience: true, sectors: true, startDate: true, results: true } }),
    prisma.bidCv.findMany({ where: { archived: false }, orderBy: { name: "asc" }, take: 100, select: { id: true, name: true, role: true, summary: true } }),
    prisma.marketingAsset.findMany({ where: PHOTO_WHERE, orderBy: { createdAt: "desc" }, take: 120, select: { id: true, title: true, tags: true, needsCredit: true, creditLine: true } }),
  ]);
  return {
    cases: cases.map(c => ({ id: c.id, title: c.title, client: c.okToName ? c.client : null, venue: c.venue, audience: c.audience, sectors: c.sectors, year: c.startDate?.getUTCFullYear() ?? null, results: c.results?.slice(0, 300) ?? null })),
    cvs: cvs.map(c => ({ id: c.id, name: c.name, role: c.role, summary: c.summary?.slice(0, 300) ?? null })),
    photos: photos.map(p => ({ ...p, src: `/api/event-records/proposals/photo/${p.id}` })),
  };
}

/** A cleared marketing photo, for a proposal. */
export function proposalPhoto(id: number) {
  return prisma.marketingAsset.findFirst({ where: { id, ...PHOTO_WHERE }, select: { fileKey: true, fileData: true, fileMime: true, fileName: true } });
}

export const DRAFT_SYSTEM = `You draft sections of event proposals for Production Solutions Group (PSG), a UK event and production management company, writing to the client.
Write in plain British English: warm, confident, specific to this client and event, short sentences, no clichés, no exclamation marks.
Never invent facts: no made-up venues, numbers, names, suppliers, prices or past events. Where a fact is needed and you weren't given it, write a short [placeholder] in square brackets.
Give only the text of the section, with no heading, no preamble and no markdown.`;

export function draftPrompt(p: { title: string; clientName: string; venue: string | null; eventDate: string | null; guests: number | null; section: Section; enquiry: { eventType: string | null; message: string | null } | null; current: string }) {
  const ask: Record<string, string> = {
    concept: "the concept: two or three lines on the look and feel of the event, written for this client",
    cover: "a one-line introduction under the proposal's title",
    venue: "two or three lines on the venue and layout",
    terms: "two lines on how accepting works: choose an option, read the PSG Event T&Cs and sign online",
    timeline: "one line introducing the timeline",
    team: "one line introducing the team",
    cases: "one line introducing the case studies",
    prices: "one line introducing the price options",
    text: `the section called "${p.section.title}"`,
  };
  return [
    `Draft ${ask[p.section.kind] ?? ask.text}.`,
    `Proposal: ${p.title}`, `Client: ${p.clientName}`,
    p.enquiry?.eventType ? `Kind of event: ${typeLabel(p.enquiry.eventType)}` : null,
    p.venue ? `Venue: ${p.venue}` : null, p.eventDate ? `Date: ${p.eventDate}` : null, p.guests ? `Guests: ${p.guests}` : null,
    p.enquiry?.message ? `What the client asked for:\n${p.enquiry.message.slice(0, 3000)}` : null,
    p.current ? `What's written so far (improve it, keep anything factual):\n${p.current.slice(0, 4000)}` : null,
  ].filter(Boolean).join("\n");
}
