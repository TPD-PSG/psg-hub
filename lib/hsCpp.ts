// Group H&S stage 7 (11 Dec 2026): Construction Phase Plans on the server. One per venue: a tour has one
// per tour stop, a sit-down show one for its venue. A new plan starts from PSG's CPP template filled in
// from the production (job, client, venue, dates) or as a copy of another venue's plan. Sign-off: signed
// for the client (the production manager, as functions of client) → reviewed by PSG's competent person →
// countersigned by a director. A change after it's signed takes the sign-off off and is the next version.
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { blankCpp, copyForVenue, cppProblems, cppStatus, readCpp } from "@/lib/hsCppCore";

const dayFmt = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
/** "Mon 12 – Tue 13 Jan 2027", or one day. */
export function dateRange(a: Date | null, b: Date | null): string {
  if (!a && !b) return "";
  const x = a ?? b!, y = b ?? a!;
  if (dayFmt(x) === dayFmt(y)) return dayFmt(x);
  return `${x.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "Europe/London" })} – ${dayFmt(y)}`;
}

const VENUE_SELECT = { name: true, address: true, city: true, postcode: true, email: true, contacts: { select: { role: true, email: true }, orderBy: { id: "asc" as const } } } as const;
type VenueBits = { name: string; address: string | null; city: string | null; postcode: string | null; email: string | null; contacts: { role: string | null; email: string | null }[] };
/** Who at a venue gets the H&S pack: a technical or production contact, else the venue's own address. */
function venueEmail(v: VenueBits): string | null {
  const tech = v.contacts.find(c => c.email && /tech|production|stage|operations|h&s|safety/i.test(c.role ?? ""));
  return tech?.email ?? v.email ?? v.contacts.find(c => c.email)?.email ?? null;
}

/** The venues a show plays: its tour stops, or its own venue. */
export async function venueOptions(productionId: number) {
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { isTour: true, startDate: true, endDate: true, venue: true, venueRef: { select: VENUE_SELECT } } });
  if (!p) return [];
  const loc = (v: VenueBits) => [v.name, v.address, v.city, v.postcode].filter(Boolean).join(", ");
  if (p.isTour) {
    const stops = await prisma.tourStop.findMany({ where: { productionId }, orderBy: [{ stopNumber: "asc" }, { startDate: "asc" }], select: { id: true, loadInDate: true, startDate: true, endDate: true, venue: { select: VENUE_SELECT } } });
    return stops.map(s => ({ tourStopId: s.id as number | null, venueName: s.venue.name, location: loc(s.venue), email: venueEmail(s.venue), getIn: dateRange(s.loadInDate ?? s.startDate, s.loadInDate && s.startDate && s.startDate > s.loadInDate ? s.startDate : null), getOut: s.endDate ? dayFmt(s.endDate) : "", getInAt: s.loadInDate ?? s.startDate }));
  }
  const name = p.venueRef?.name ?? p.venue ?? "";
  return name ? [{ tourStopId: null as number | null, venueName: name, location: p.venueRef ? loc(p.venueRef) : name, email: p.venueRef ? venueEmail(p.venueRef) : null, getIn: p.startDate ? dayFmt(p.startDate) : "", getOut: p.endDate ? dayFmt(p.endDate) : "", getInAt: p.startDate }] : [];
}

export async function cppDetail(id: number, userId: number, role: string) {
  const cpp = await prisma.hsCpp.findUnique({
    where: { id },
    include: { pack: { select: { id: true, companyId: true, productionId: true, consultant: true, competentUserId: true, competentName: true, competentQual: true, production: { select: { name: true, logoUrl: true } }, company: { select: { entityId: true } }, cpps: { orderBy: { id: "asc" }, select: { id: true, venueName: true, tourStopId: true, version: true, clientAt: true, reviewedAt: true, counterAt: true } } } } },
  });
  if (!cpp) return null;
  const [access, venues, profile] = await Promise.all([
    hsAccess(userId, role), venueOptions(cpp.pack.productionId),
    cpp.pack.company.entityId ? prisma.companyProfile.findUnique({ where: { entityId: cpp.pack.company.entityId }, select: { legalName: true, companyNumber: true, registeredAddress: true, tradingAddress: true } }) : null,
  ]);
  const hsEditor = canEdit(access, cpp.pack.companyId);
  const data = readCpp(cpp.data);
  const { clientSignature, counterSignature, pack, ...rest } = cpp;
  const used = new Set(pack.cpps.map(c => c.tourStopId ?? 0));
  const sigs = { client: clientSignature, counter: counterSignature };
  return {
    cpp: { ...rest, data, status: cppStatus(cpp) },
    // Signatures go to the editor only for the PDF (they're the people's own marks on their own plan)
    signatures: sigs,
    showLogoUrl: pack.production.logoUrl,
    pack: { id: pack.id, productionId: pack.productionId, show: pack.production.name, consultant: pack.consultant, competentUserId: pack.competentUserId, competentName: pack.competentName, competentQual: pack.competentQual },
    plans: pack.cpps.map(c => ({ id: c.id, venueName: c.venueName, version: c.version, status: cppStatus(c), getIn: venues.find(v => (v.tourStopId ?? 0) === (c.tourStopId ?? 0))?.getIn ?? "" })),
    venuesLeft: venues.filter(v => !used.has(v.tourStopId ?? 0)).map(v => ({ tourStopId: v.tourStopId, venueName: v.venueName, getIn: v.getIn })),
    problems: cppProblems(data),
    footer: { legalName: profile?.legalName ?? null, companyNumber: profile?.companyNumber ?? null, address: profile?.tradingAddress ?? profile?.registeredAddress ?? null },
    me: { id: userId, admin: access.admin, hsEditor, review: hsEditor || pack.competentUserId === userId },
  };
}
export type CppDetail = NonNullable<Awaited<ReturnType<typeof cppDetail>>>;

/** A new plan for a venue: from the template filled in from the production, or copied from another venue's plan. */
export async function createCpp(pack: { id: number; productionId: number; consultant: string | null; competentName: string | null }, tourStopId: number | null, userId: number, copyFromId: number | null) {
  const venues = await venueOptions(pack.productionId);
  const v = venues.find(x => (x.tourStopId ?? 0) === (tourStopId ?? 0));
  if (!v) return { error: "Pick one of the show's venues" } as const;
  if (await prisma.hsCpp.findFirst({ where: { packId: pack.id, tourStopId }, select: { id: true } })) return { error: `${v.venueName} already has a plan` } as const;
  let data;
  if (copyFromId) {
    const from = await prisma.hsCpp.findFirst({ where: { id: copyFromId, packId: pack.id }, select: { data: true } });
    if (!from) return { error: "Pick one of this show's plans to copy" } as const;
    data = copyForVenue(readCpp(from.data), v);
  } else {
    const [prod, me] = await Promise.all([
      prisma.production.findUnique({ where: { id: pack.productionId }, select: { name: true, bdClient: { select: { name: true } } } }),
      prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    ]);
    data = {
      ...blankCpp(), jobName: prod?.name ?? "", client: prod?.bdClient?.name ?? "", location: v.location, getIn: v.getIn, getOut: v.getOut,
      consultant: pack.consultant ?? (pack.competentName ? `None: plan reviewed by PSG's competent person, ${pack.competentName}` : "None: plan reviewed by PSG's competent person"),
      compiledBy: me?.name ? `${me.name}, Production Solutions Group` : "",
    };
  }
  const cpp = await prisma.hsCpp.create({ data: { packId: pack.id, tourStopId, venueName: v.venueName, data: JSON.stringify(data), createdById: userId } });
  return { id: cpp.id } as const;
}

const SIGNOFF_OFF = { clientById: null, clientName: null, clientSignature: null, clientAt: null, reviewedById: null, reviewedName: null, reviewedAt: null, counterById: null, counterName: null, counterSignature: null, counterAt: null };
/** Save the plan. Once it's been signed for the client, a change takes the sign-off off and is the next version. */
export async function saveCpp(cpp: { id: number; clientAt: Date | null; version: number }, b: Record<string, unknown>) {
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const data = readCpp(b.data);
  await prisma.hsCpp.update({ where: { id: cpp.id }, data: {
    data: JSON.stringify(data), clientRepName: text(b.clientRepName, 160), clientRepContact: text(b.clientRepContact, 300),
    ...(cpp.clientAt ? { ...SIGNOFF_OFF, version: cpp.version + 1 } : {}),
  } });
  return { ok: true } as const;
}
