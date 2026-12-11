// Group H&S stage 7 part 2 (12 Dec 2026): the rest of a show pack, on the server. Each venue's own RAMS
// asked for and kept, and the pack sent to each venue before its get-in; an outside consultant's RAMS
// uploaded instead of writing the pack in the Hub; step 4 of the sign-off, read and signed by the company
// and crew (crew booked on the show and the show's team come in by themselves, others are added by name);
// and everything the whole-pack PDF needs.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { raDetail } from "@/lib/hsRa";
import { msDetail } from "@/lib/hsShowMs";
import { cppDetail, venueOptions } from "@/lib/hsCpp";
import { cppStatus } from "@/lib/hsCppCore";
import { PHASES, packStatus, readersToAdd, venueRams, venueSent, type ReaderCandidate } from "@/lib/hsShowCore";

const same = (a: number | null, b: number | null) => (a ?? 0) === (b ?? 0);

/** The show's venues with what's been asked, received and sent for each. */
export async function packVenues(pack: { id: number; productionId: number; counterAt: Date | null }) {
  const [venues, rows, cpps] = await Promise.all([
    venueOptions(pack.productionId),
    prisma.hsPackVenue.findMany({ where: { packId: pack.id }, select: { id: true, tourStopId: true, venueName: true, askedAt: true, askedTo: true, receivedAt: true, fileName: true, sentAt: true, sentTo: true, sentName: true, sentCounterAt: true } }),
    prisma.hsCpp.findMany({ where: { packId: pack.id }, select: { id: true, tourStopId: true, version: true, clientAt: true, reviewedAt: true, counterAt: true } }),
  ]);
  return venues.map(v => {
    const r = rows.find(x => same(x.tourStopId, v.tourStopId)) ?? null;
    const c = cpps.find(x => same(x.tourStopId, v.tourStopId)) ?? null;
    return {
      tourStopId: v.tourStopId, venueName: v.venueName, getIn: v.getIn, getInAt: v.getInAt?.toISOString() ?? null, email: v.email,
      cpp: c ? { id: c.id, version: c.version, status: cppStatus(c) } : null,
      rams: r ? venueRams(r) : "not_asked" as const, askedAt: r?.askedAt?.toISOString() ?? null, askedTo: r?.askedTo ?? null, receivedAt: r?.receivedAt?.toISOString() ?? null, fileName: r?.fileName ?? null,
      sent: r ? venueSent(r, pack.counterAt) : "not_sent" as const, sentAt: r?.sentAt?.toISOString() ?? null, sentTo: r?.sentTo ?? null, sentName: r?.sentName ?? null,
    };
  });
}
export type PackVenue = Awaited<ReturnType<typeof packVenues>>[number];

/** The venue's row on the pack, made the first time something is recorded for it. Null if it isn't one of the show's venues. */
export async function venueRow(pack: { id: number; productionId: number }, tourStopId: number | null) {
  const v = (await venueOptions(pack.productionId)).find(x => same(x.tourStopId, tourStopId));
  if (!v) return null;
  const row = await prisma.hsPackVenue.findFirst({ where: { packId: pack.id, tourStopId } });
  return { venue: v, row: row ?? await prisma.hsPackVenue.create({ data: { packId: pack.id, tourStopId, venueName: v.venueName } }) };
}

// ── Read and sign (step 4) ──
/** Who should read it: crew booked on the show, then the show's team. */
export async function readerCandidates(productionId: number): Promise<ReaderCandidate[]> {
  const [crew, team] = await Promise.all([
    prisma.productionCrew.findMany({ where: { productionId }, orderBy: { id: "asc" }, select: { role: true, crew: { select: { id: true, name: true, userId: true } } } }),
    prisma.productionTeam.findMany({ where: { productionId, user: { deactivatedAt: null } }, orderBy: { id: "asc" }, select: { user: { select: { id: true, name: true, email: true } } } }),
  ]);
  return [
    ...crew.map(c => ({ userId: c.crew.userId, crewId: c.crew.id, name: c.crew.name, role: c.role ?? "Crew" })),
    ...team.map(t => ({ userId: t.user.id, crewId: null, name: t.user.name || t.user.email, role: "Production team" })),
  ];
}

/** Bring the read list up to date with the crew booked and the show's team. Tells newcomers with a login once the pack is countersigned. */
export async function syncReaders(pack: { id: number; productionId: number; counterAt: Date | null }, show: string) {
  const existing = await prisma.hsPackReader.findMany({ where: { packId: pack.id }, select: { userId: true, crewId: true } });
  const add = readersToAdd(existing, await readerCandidates(pack.productionId));
  for (const a of add) await prisma.hsPackReader.create({ data: { packId: pack.id, userId: a.userId, crewId: a.crewId, name: a.name.slice(0, 160), role: a.role?.slice(0, 120) ?? null } }).catch(() => null);
  if (pack.counterAt) await tellReaders(add.map(a => a.userId).filter((x): x is number => x != null), show, pack.id);
  return add.length;
}

/** Ask people with a login to read and sign the pack (in My H&S, or the crew app). */
export async function tellReaders(userIds: number[], show: string, packId: number) {
  if (!userIds.length) return;
  const crew = new Set((await prisma.user.findMany({ where: { id: { in: userIds }, role: "crew" }, select: { id: true } })).map(u => u.id));
  const staff = userIds.filter(id => !crew.has(id)), crewIds = userIds.filter(id => crew.has(id));
  const title = `${show}: read and sign the H&S pack`;
  await notify(staff, { kind: "hs_ra", title, body: null, link: `/health-safety/show-rams/read/${packId}` }).catch(() => null);
  await notify(crewIds, { kind: "hs_ra", title, body: null, link: `/crew-app/hs-pack/${packId}` }).catch(() => null);
}

/** The reader row for this person on the pack: by their login, or their crew record's login. */
export async function myReaderRow(packId: number, userId: number) {
  const crew = await prisma.crew.findFirst({ where: { userId }, select: { id: true } });
  return prisma.hsPackReader.findFirst({ where: { packId, OR: [{ userId }, ...(crew ? [{ crewId: crew.id }] : [])] } });
}

/** Packs this person is asked to read and sign (countersigned packs they're on the list for). */
export async function myPacksToRead(userId: number) {
  const crew = await prisma.crew.findFirst({ where: { userId }, select: { id: true } });
  const rows = await prisma.hsPackReader.findMany({
    where: { OR: [{ userId }, ...(crew ? [{ crewId: crew.id }] : [])], pack: { counterAt: { not: null } } },
    select: { signedAt: true, pack: { select: { id: true, production: { select: { name: true, archived: true } } } } },
  });
  return rows.filter(r => !r.pack.production.archived).map(r => ({ packId: r.pack.id, show: r.pack.production.name, signedAt: r.signedAt?.toISOString() ?? null }));
}

/** What a reader sees: the show, who signed it off, and whether they've signed. */
export async function readerView(packId: number, userId: number) {
  const pack = await prisma.hsShowPack.findUnique({ where: { id: packId }, select: { id: true, consultant: true, competentName: true, competentQual: true, writtenName: true, writtenAt: true, reviewedName: true, reviewedAt: true, counterName: true, counterAt: true, production: { select: { name: true } }, company: { select: { name: true } }, _count: { select: { ras: { where: { status: { not: "archived" } } }, methods: true, cpps: true, files: true } } } });
  if (!pack) return null;
  const me = await myReaderRow(packId, userId);
  if (!me) return null;
  return {
    pack: { id: pack.id, show: pack.production.name, company: pack.company.name, consultant: pack.consultant, competentName: pack.competentName, competentQual: pack.competentQual, writtenName: pack.writtenName, writtenAt: pack.writtenAt, reviewedName: pack.reviewedName, reviewedAt: pack.reviewedAt, counterName: pack.counterName, counterAt: pack.counterAt, status: packStatus(pack), counts: pack._count },
    me: { name: me.name, signedAt: me.signedAt?.toISOString() ?? null },
  };
}

// ── The whole pack, for its PDF ──
/** Everything the whole-pack PDF needs, in the pack's order: RAs by phase, then method statements, then
 *  the Construction Phase Plans (one venue's, or all of them), the venues and the read list. */
export async function packExport(packId: number, userId: number, role: string, tourStopId: number | null | "all") {
  const pack = await prisma.hsShowPack.findUnique({
    where: { id: packId },
    select: { id: true, productionId: true, consultant: true, competentName: true, competentQual: true, rehearsalRoom: true, writtenName: true, writtenAt: true, reviewedName: true, reviewedAt: true, counterName: true, counterSignature: true, counterAt: true, highAgreed: true,
      production: { select: { name: true, logoUrl: true } }, company: { select: { name: true } },
      ras: { where: { status: { not: "archived" } }, select: { id: true, ref: true, phase: true } },
      methods: { orderBy: { number: "asc" }, select: { id: true } },
      cpps: { orderBy: { id: "asc" }, select: { id: true, tourStopId: true } },
      files: { orderBy: { id: "asc" }, select: { id: true, name: true } },
      readers: { orderBy: [{ name: "asc" }], select: { name: true, role: true, signedAt: true, via: true } } },
  });
  if (!pack) return null;
  const order = (p: string | null) => { const i = PHASES.findIndex(x => x.key === p); return i < 0 ? 99 : i; };
  const ras = [...pack.ras].sort((a, b) => order(a.phase) - order(b.phase) || a.ref.localeCompare(b.ref));
  const cppIds = pack.cpps.filter(c => tourStopId === "all" || same(c.tourStopId, tourStopId)).map(c => c.id);
  const [raDetails, msDetails, cppDetails, venues] = await Promise.all([
    Promise.all(ras.map(r => raDetail(r.id, userId, role))),
    Promise.all(pack.methods.map(m => msDetail(m.id, userId, role))),
    Promise.all(cppIds.map(id => cppDetail(id, userId, role))),
    packVenues(pack),
  ]);
  return {
    showLogoUrl: pack.production.logoUrl,
    pack: { id: pack.id, show: pack.production.name, company: pack.company.name, consultant: pack.consultant, competentName: pack.competentName, competentQual: pack.competentQual, rehearsalRoom: pack.rehearsalRoom,
      writtenName: pack.writtenName, writtenAt: pack.writtenAt?.toISOString() ?? null, reviewedName: pack.reviewedName, reviewedAt: pack.reviewedAt?.toISOString() ?? null,
      counterName: pack.counterName, counterSignature: pack.counterSignature, counterAt: pack.counterAt?.toISOString() ?? null, highAgreed: pack.highAgreed, status: packStatus(pack) },
    phases: PHASES.map(p => ({ key: p.key, label: p.label })),
    ras: raDetails.filter(x => x != null),
    methods: msDetails.filter(x => x != null),
    cpps: cppDetails.filter(x => x != null),
    files: pack.files,
    venues: tourStopId === "all" ? venues : venues.filter(v => same(v.tourStopId, tourStopId)),
    readers: pack.readers.map(r => ({ name: r.name, role: r.role, signedAt: r.signedAt?.toISOString() ?? null, via: r.via })),
  };
}
export type PackExport = NonNullable<Awaited<ReturnType<typeof packExport>>>;
