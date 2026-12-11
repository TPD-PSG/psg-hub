// Group H&S stage 3 (10 Dec 2026): the risk assessment register on the server. Who may change what:
// admins and the group H&S leads for every company, a company's own H&S lead for that company's
// assessments. Countersigning: the same people, but one still High after controls needs an admin
// (a director). Staff see them all and sign the ones they must read.
import { prisma } from "@/lib/prisma";
import { hsAccess, type HsAccess } from "@/lib/hsPolicy";
import { hsBands, hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { validScore } from "@/lib/hsCore";
import { displayStatus, parseAffected, raScores, AFFECTED, type HazardRow } from "@/lib/hsRaCore";

export const canEdit = (a: HsAccess, companyId: number) => a.admin || a.groupLead || a.companyIds.includes(companyId);
export const SIGNATURE_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
export const okSignature = (s: unknown): s is string => typeof s === "string" && SIGNATURE_RE.test(s) && s.length < 400_000;

const HAZARD_SELECT = { id: true, sortOrder: true, hazard: true, effects: true, likelihood: true, severity: true, controls: true, furtherAction: true, revisedLikelihood: true, revisedSeverity: true, actionOwner: true, actionDue: true, severityReason: true } as const;

/** The register: every assessment in the companies this person can see, with its scores and status. */
export async function raRegister(userId: number, role: string, limit: number[] | null) {
  const [access, all, bands] = await Promise.all([hsAccess(userId, role), hsCompanies(), hsBands()]);
  const companies = visibleCompanies(all, limit);
  const ras = await prisma.hsRiskAssessment.findMany({
    where: { companyId: { in: companies.map(c => c.id) }, packId: null, library: false }, // stage 7: show RAs and the library live on Show RAMS and CPPs
    orderBy: [{ ref: "asc" }],
    select: { id: true, ref: true, title: true, status: true, reviewDue: true, reviewReason: true, assessedAt: true, counterAt: true, importedFrom: true, companyId: true, company: { select: { code: true, name: true } }, hazards: { select: HAZARD_SELECT }, readers: { select: { userId: true, signedAt: true } } },
  });
  const now = new Date();
  return {
    me: { admin: access.admin, groupLead: access.groupLead, editCompanyIds: companies.filter(c => canEdit(access, c.id)).map(c => c.id) },
    bands,
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    ras: ras.map(r => {
      const s = raScores(r.hazards as HazardRow[], bands);
      const mine = r.readers.find(x => x.userId === userId);
      return {
        id: r.id, ref: r.ref, title: r.title, status: r.status, company: r.company, companyId: r.companyId, reviewDue: r.reviewDue, reviewReason: r.reviewReason, imported: !!r.importedFrom,
        before: s.before, after: s.after, display: displayStatus(r as never, bands, now),
        readers: r.readers.length, read: r.readers.filter(x => x.signedAt).length, toRead: !!mine && !mine.signedAt && r.status === "current",
      };
    }),
  };
}
export type RaRegister = Awaited<ReturnType<typeof raRegister>>;

/** One assessment, everything the editor and the PDF need. */
export async function raDetail(id: number, userId: number, role: string) {
  const ra = await prisma.hsRiskAssessment.findUnique({
    where: { id },
    include: { company: { select: { id: true, code: true, name: true, entityId: true } }, hazards: { select: HAZARD_SELECT, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, readers: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      // Stage 6: incidents that reopened it (newest first)
      incidents: { orderBy: { occurredAt: "desc" }, take: 20, select: { id: true, year: true, number: true, kind: true, occurredAt: true, productionId: true, hsCompanyId: true, entity: { select: { slug: true } } } },
      // Stage 7: the show pack it's in (show RAs are written by the show's team)
      pack: { select: { id: true, productionId: true, production: { select: { name: true, logoUrl: true } } } } },
  });
  if (!ra) return null;
  const [access, bands, profile] = await Promise.all([
    hsAccess(userId, role), hsBands(),
    ra.company.entityId ? prisma.companyProfile.findUnique({ where: { entityId: ra.company.entityId }, select: { legalName: true, companyNumber: true } }) : null,
  ]);
  // Stage 7: a show's RA is written by the show's team (any staff who can see the production's H&S)
  const edit = canEdit(access, ra.companyId) || (ra.packId != null && (role === "admin" || role === "member"));
  const staff = edit ? await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }) : null;
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  return {
    ra: { ...ra, affected: parseAffected(ra.affected) },
    bands,
    showLogoUrl: ra.pack?.production.logoUrl ?? null,
    footer: { legalName: profile?.legalName ?? null, companyNumber: profile?.companyNumber ?? null },
    me: { id: userId, name: me?.name ?? "", admin: access.admin, edit, reader: ra.readers.find(r => r.userId === userId) ?? null },
    staff: staff?.map(u => ({ id: u.id, name: u.name || u.email })) ?? null,
  };
}
export type RaDetail = NonNullable<Awaited<ReturnType<typeof raDetail>>>;

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
/** The page's hazard rows, tidied. Scores must be 1–5 or empty (a draft can be half written). */
export function readHazards(input: unknown): { rows: Omit<HazardRow, "actionDue">[] & { actionDue: Date | null }[] } | { error: string } {
  if (!Array.isArray(input)) return { error: "No hazards sent" };
  if (input.length > 60) return { error: "That's a lot of hazards: split it into two assessments" };
  const rows = [];
  for (const [i, h] of (input as Record<string, unknown>[]).entries()) {
    const scores = [num(h.likelihood), num(h.severity), num(h.revisedLikelihood), num(h.revisedSeverity)];
    if (scores.some(s => s !== null && !validScore(s))) return { error: `Hazard ${i + 1}: scores are 1 to 5` };
    const due = h.actionDue ? new Date(String(h.actionDue)) : null;
    if (due && Number.isNaN(due.getTime())) return { error: `Hazard ${i + 1}: that date isn't right` };
    rows.push({
      hazard: text(h.hazard, 2000) ?? "", effects: text(h.effects, 2000), likelihood: scores[0] ?? 0, severity: scores[1] ?? 0, controls: text(h.controls, 12000),
      furtherAction: text(h.furtherAction, 4000), revisedLikelihood: scores[2], revisedSeverity: scores[3], actionOwner: text(h.actionOwner, 120), actionDue: due, severityReason: text(h.severityReason, 500),
    });
  }
  return { rows } as never;
}
export function readAffected(v: unknown): string {
  const out: Record<string, boolean> = {};
  if (v && typeof v === "object") for (const a of AFFECTED) { const x = (v as Record<string, unknown>)[a.key]; if (typeof x === "boolean") out[a.key] = x; }
  return JSON.stringify(out);
}
export { hsAccess };
