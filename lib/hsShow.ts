// Group H&S stage 7 (11 Dec 2026): show H&S packs and the library of show RAs, on the server. A pack is
// one per production and can be started on the production (Productions › H&S) or from Health & Safety ›
// Show RAMS and CPPs. Show RAs are ordinary risk assessments (same editor, same layout and PDF) with a
// pack and a phase; library RAs are written once, then copied into a show and changed for it.
import { prisma } from "@/lib/prisma";
import { lettersWaiting } from "@/lib/hsCdm";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { hsBands } from "@/lib/hsOverview";
import { displayStatus, parseAffected, raScores, type HazardRow } from "@/lib/hsRaCore";
import { cppStatus } from "@/lib/hsCppCore";
import { packVenues } from "@/lib/hsPackParts";
import { msPhaseKeys } from "@/lib/hsRaImportCore";
import { PHASES, highRas, libraryInDate, msLibStatus, nextLibraryRef, nextShowRef, packStatus, readIds, readSteps, shortRef, writeProblems, type PhaseKey } from "@/lib/hsShowCore";

const HAZARDS = { select: { hazard: true, effects: true, likelihood: true, severity: true, controls: true, furtherAction: true, revisedLikelihood: true, revisedSeverity: true, actionOwner: true, actionDue: true, severityReason: true }, orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] };
const RA_SELECT = { id: true, ref: true, title: true, status: true, phase: true, location: true, description: true, affected: true, reviewDue: true, assessedAt: true, counterAt: true, fromLibraryId: true, libraryPhases: true, hazards: HAZARDS } as const;

/** PSG's H&S company: show packs are PSG's (falls back to the first company if the code ever changes). */
export async function psgHsCompany() {
  return (await prisma.hsCompany.findUnique({ where: { code: "PSG" }, select: { id: true, code: true, name: true } }))
    ?? (await prisma.hsCompany.findFirst({ orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true } }));
}

/** The next date a show pack matters: the first tour stop (or the production) still to come. */
async function nextDates(productionIds: number[], now: Date) {
  const [stops, prods] = await Promise.all([
    prisma.tourStop.findMany({ where: { productionId: { in: productionIds } }, select: { productionId: true, loadInDate: true, startDate: true, venue: { select: { name: true } } } }),
    prisma.production.findMany({ where: { id: { in: productionIds } }, select: { id: true, startDate: true, endDate: true } }),
  ]);
  const out = new Map<number, { at: Date; what: string } | null>();
  for (const p of prods) {
    const own = stops.filter(s => s.productionId === p.id).map(s => ({ at: s.loadInDate ?? s.startDate, what: `Get-in ${s.venue.name}` })).filter((s): s is { at: Date; what: string } => !!s.at && s.at >= now).sort((a, b) => +a.at - +b.at);
    if (own.length) out.set(p.id, own[0]);
    else if (p.startDate && p.startDate >= now) out.set(p.id, { at: p.startDate, what: "Starts" });
    else if (p.endDate && p.endDate >= now) out.set(p.id, { at: p.endDate, what: "Running until" });
    else out.set(p.id, null);
  }
  return out;
}

/** Health & Safety › Show RAMS and CPPs: every pack, the library, and productions without a pack yet. */
export async function showRamsPage(userId: number, role: string, limit: number[] | null) {
  const [access, company, bands] = await Promise.all([hsAccess(userId, role), psgHsCompany(), hsBands()]);
  const prodScope = limit ? { entityId: { in: limit } } : {};
  const packs = await prisma.hsShowPack.findMany({
    where: { production: prodScope },
    orderBy: { createdAt: "desc" },
    select: { id: true, productionId: true, consultant: true, writtenAt: true, reviewedAt: true, counterAt: true, company: { select: { name: true } }, production: { select: { name: true, archived: true } }, _count: { select: { ras: true, files: true } } },
  });
  const next = await nextDates(packs.map(p => p.productionId), new Date());
  const lib = await prisma.hsRiskAssessment.findMany({ where: { library: true, status: { not: "archived" } }, orderBy: { ref: "asc" }, select: { id: true, ref: true, title: true, status: true, libraryPhases: true, assessedAt: true, counterAt: true, reviewDue: true, reviewReason: true, hazards: HAZARDS } });
  const without = await prisma.production.findMany({ where: { ...prodScope, archived: false, hsShowPack: null }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 300 });
  const directors = await prisma.user.count({ where: { role: "admin", deactivatedAt: null } });
  return {
    me: { admin: access.admin, editLibrary: !!company && canEdit(access, company.id) },
    company,
    bands,
    packs: packs.map(p => ({
      id: p.id, productionId: p.productionId, show: p.production.name, archived: p.production.archived, company: p.company.name,
      who: p.consultant ? `${p.consultant}, ${p._count.files ? "uploaded" : "outside consultant"}` : "PSG, no consultant", status: packStatus(p), ras: p._count.ras, next: next.get(p.productionId) ?? null,
    })),
    library: lib.map(r => {
      const s = raScores(r.hazards as HazardRow[], bands);
      return { id: r.id, ref: r.ref, title: r.title, status: r.status, phases: r.libraryPhases, after: s.after, display: displayStatus(r as never, bands), inDate: libraryInDate(r) };
    }),
    msLibrary: (await prisma.hsMsLibrary.findMany({ where: { archived: false }, orderBy: { title: "asc" }, select: { id: true, title: true, summary: true, phases: true, writtenAt: true, counterAt: true, reviewDue: true } })).map(({ writtenAt, counterAt, reviewDue, ...l }) => ({ ...l, status: msLibStatus({ writtenAt, counterAt, reviewDue }) })),
    productions: without,
    directors,
    // CDM appointment letters waiting for a signature (13 Dec 2026)
    cdmWaiting: await lettersWaiting(limit ? (await prisma.production.findMany({ where: prodScope, select: { id: true } })).map(p => p.id) : null),
  };
}
export type ShowRamsPage = Awaited<ReturnType<typeof showRamsPage>>;

/** One show's pack, everything the production's H&S tab shows. */
export async function packDetail(productionId: number, userId: number, role: string) {
  const pack = await prisma.hsShowPack.findUnique({
    where: { productionId },
    include: { company: { select: { id: true, name: true } }, production: { select: { name: true, isTour: true } }, ras: { where: { status: { not: "archived" } }, orderBy: { ref: "asc" }, select: { ...RA_SELECT, readers: { select: { signedAt: true } } } },
      methods: { orderBy: { number: "asc" }, select: { id: true, number: true, title: true, summary: true, steps: true, raIds: true, ppe: true, writtenAt: true, reviewedAt: true, counterAt: true, fromLibraryId: true } },
      cpps: { orderBy: { id: "asc" }, select: { id: true, tourStopId: true, venueName: true, version: true, clientAt: true, reviewedAt: true, counterAt: true } },
      files: { orderBy: { id: "asc" }, select: { id: true, name: true, size: true, uploadedName: true, createdAt: true } },
      readers: { orderBy: [{ signedAt: "asc" }, { name: "asc" }], select: { id: true, name: true, role: true, userId: true, crewId: true, signedAt: true, via: true } } },
  });
  if (!pack) return null;
  const [access, bands] = await Promise.all([hsAccess(userId, role), hsBands()]);
  const hsEditor = canEdit(access, pack.companyId);
  const forChecks = pack.ras.map(r => ({ ...r, affected: parseAffected(r.affected), hazards: r.hazards as HazardRow[] }));
  const high = highRas(forChecks, bands);
  const [library, staff] = await Promise.all([
    prisma.hsRiskAssessment.findMany({ where: { library: true, status: { not: "archived" } }, orderBy: { ref: "asc" }, select: { id: true, ref: true, title: true, status: true, libraryPhases: true, counterAt: true, reviewDue: true, reviewReason: true } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
  ]);
  const methods = pack.methods.map(m => ({ ...m, steps: readSteps(m.steps), raIds: readIds(m.raIds) }));
  const libIds = [...new Set(methods.map(m => m.fromLibraryId).filter((x): x is number => x != null))];
  const libPhases = new Map((libIds.length ? await prisma.hsMsLibrary.findMany({ where: { id: { in: libIds } }, select: { id: true, phases: true } }) : []).map(l => [l.id, l.phases]));
  const venues = await packVenues(pack);
  const { ras: _r, methods: _m, cpps, files, readers, ...rest } = pack;
  void _m; void _r;
  return {
    pack: { ...rest, counterSignature: undefined, signedWithSignature: !!pack.counterSignature, status: packStatus(pack) },
    bands,
    phases: PHASES.map(ph => {
      const mine = forChecks.filter(r => r.phase === ph.key);
      return {
        key: ph.key, no: ph.no, label: ph.label, note: ph.note,
        ras: mine.map(r => {
          const s = raScores(r.hazards, bands);
          return { id: r.id, ref: r.ref, title: r.title, status: r.status, display: displayStatus(r as never, bands), after: s.after, fromLibrary: !!r.fromLibraryId };
        }),
      };
    }),
    counts: { ras: forChecks.length, high: high.length, read: readers.filter(x => x.signedAt).length, readers: readers.length },
    problems: writeProblems(forChecks.map(r => ({ ...r })), bands, methods, pack.consultant ? files.length : null),
    // One Construction Phase Plan per venue the show plays; each venue's own RAMS, and the pack sent to it
    venues,
    files: files.map(f => ({ ...f, createdAt: f.createdAt.toISOString() })),
    readers: readers.map(r => ({ ...r, signedAt: r.signedAt?.toISOString() ?? null })),
    otherPlans: cpps.filter(c => !venues.some(v => (v.tourStopId ?? 0) === (c.tourStopId ?? 0))).map(c => ({ id: c.id, venueName: c.venueName, version: c.version, status: cppStatus(c) })),
    methods: methods.map(m => ({ id: m.id, number: m.number, title: m.title, summary: m.summary, linked: forChecks.filter(r => m.raIds.includes(r.id)).map(r => shortRef(r.ref)), status: packStatus(m),
      phases: msPhaseKeys(m.raIds, forChecks, m.fromLibraryId ? libPhases.get(m.fromLibraryId) : null) })),
    high: high.map(r => ({ id: r.id, ref: r.ref, title: r.title })),
    library: library.map(l => ({ id: l.id, ref: l.ref, title: l.title, phases: l.libraryPhases, ready: l.status === "current", inDate: libraryInDate(l), inPack: forChecks.some(r => r.fromLibraryId === l.id) })),
    msLibrary: (await prisma.hsMsLibrary.findMany({ where: { archived: false }, orderBy: { title: "asc" }, select: { id: true, title: true, summary: true, phases: true, writtenAt: true, counterAt: true, reviewDue: true } })).map(({ writtenAt, counterAt, reviewDue, ...l }) => ({ ...l, status: msLibStatus({ writtenAt, counterAt, reviewDue }), inPack: methods.some(m => m.fromLibraryId === l.id) })),
    staff: staff.map(u => ({ id: u.id, name: u.name || u.email })),
    me: { id: userId, admin: access.admin, hsEditor, review: hsEditor || pack.competentUserId === userId },
  };
}
export type PackDetail = NonNullable<Awaited<ReturnType<typeof packDetail>>>;

/** Start a show's pack (PSG's, written by PSG unless an outside consultant is named later). */
export async function createPack(productionId: number, userId: number) {
  const company = await psgHsCompany();
  if (!company) return { error: "There's no H&S company set up yet" } as const;
  const existing = await prisma.hsShowPack.findUnique({ where: { productionId }, select: { id: true } });
  if (existing) return { id: existing.id } as const;
  const p = await prisma.hsShowPack.create({ data: { productionId, companyId: company.id, createdById: userId } });
  return { id: p.id } as const;
}

/** Any change to the pack's content takes its sign-off off: it's written, reviewed and countersigned as it stands.
 *  If it had been countersigned, everyone reads and signs the new one too. */
export async function resetPackSignoff(packId: number) {
  const was = await prisma.hsShowPack.findUnique({ where: { id: packId }, select: { counterAt: true } });
  if (was?.counterAt) await prisma.hsPackReader.updateMany({ where: { packId }, data: { signedAt: null, via: null } });
  await prisma.hsShowPack.update({ where: { id: packId }, data: { writtenById: null, writtenName: null, writtenAt: null, reviewedById: null, reviewedName: null, reviewedAt: null, counterById: null, counterName: null, counterSignature: null, counterAt: null, highAgreed: false } });
}

async function freshShowRef(packId: number, phase: PhaseKey) {
  const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: `SP${packId} ` } }, select: { ref: true } })).map(r => r.ref);
  return nextShowRef(packId, phase, refs);
}

/** A show-specific RA, a draft in the phase. */
export async function newShowRa(pack: { id: number; companyId: number }, phase: PhaseKey, title: string, userId: number) {
  const ra = await prisma.hsRiskAssessment.create({ data: { companyId: pack.companyId, packId: pack.id, phase, ref: await freshShowRef(pack.id, phase), title, status: "draft", createdById: userId } });
  await resetPackSignoff(pack.id);
  return ra;
}

/** Copy a library RA into the show: everything but the signatures and read list, as a draft to change for the show. */
export async function copyFromLibrary(pack: { id: number; companyId: number }, phase: PhaseKey, libraryId: number, userId: number) {
  const lib = await prisma.hsRiskAssessment.findFirst({ where: { id: libraryId, library: true }, include: { hazards: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } });
  if (!lib) return null;
  // In date in the library: it goes in signed, with the library's sign-off and review date (11 Dec).
  const signed = libraryInDate(lib)
    ? { status: "current", location: lib.location, reviewDue: lib.reviewDue,
        assessedById: lib.assessedById, assessedName: lib.assessedName, assessedPosition: lib.assessedPosition, assessedSignature: lib.assessedSignature, assessedAt: lib.assessedAt,
        counterById: lib.counterById, counterName: lib.counterName, counterPosition: lib.counterPosition, counterSignature: lib.counterSignature, counterAt: lib.counterAt }
    : { status: "draft", location: null };
  const ra = await prisma.hsRiskAssessment.create({
    data: {
      companyId: pack.companyId, packId: pack.id, phase, ref: await freshShowRef(pack.id, phase), title: lib.title, createdById: userId, fromLibraryId: lib.id,
      ...signed, description: lib.description, affected: lib.affected, ppe: lib.ppe, links: lib.links,
      hazards: { create: lib.hazards.map(h => ({ sortOrder: h.sortOrder, hazard: h.hazard, effects: h.effects, likelihood: h.likelihood, severity: h.severity, controls: h.controls, furtherAction: h.furtherAction, revisedLikelihood: h.revisedLikelihood, revisedSeverity: h.revisedSeverity, actionOwner: null, actionDue: null, severityReason: h.severityReason })) },
    },
  });
  await resetPackSignoff(pack.id);
  return ra;
}

/** A new library RA (To write, or a draft to write now). */
export async function newLibraryRa(companyId: number, title: string, phases: string | null, toWrite: boolean, userId: number) {
  const refs = (await prisma.hsRiskAssessment.findMany({ where: { ref: { startsWith: "LIB " } }, select: { ref: true } })).map(r => r.ref);
  return prisma.hsRiskAssessment.create({ data: { companyId, library: true, libraryPhases: phases, ref: nextLibraryRef(refs), title, status: toWrite ? "to_write" : "draft", createdById: userId } });
}
