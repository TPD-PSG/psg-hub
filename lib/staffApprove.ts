// Phone app stage 7j (11 Dec 2026): more for the Approve tab. Recruitment jobs and offers for a company's
// named approvers, staffing costers sent to you to sign off, and H&S sign-offs waiting on you (risk
// assessments to countersign; show packs, method statements and CPPs to review or countersign). Like the
// rest of Approve this only gathers the lists: deciding goes through each one's own Hub route and checks.
import { prisma } from "@/lib/prisma";
import { companyLimit } from "@/lib/companyScope";
import { canApprove, parseIds } from "@/lib/recruitmentCore";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { stillHigh, type HazardRow } from "@/lib/hsRaCore";
import { hsBands } from "@/lib/hsOverview";
import { canStep } from "@/lib/hsShowCore";
import { costerTotals } from "@/lib/staffingCoster";
import { parseContent } from "@/lib/staffingCosterServer";

type Who = { id: number; role: string };
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export type HsSignItem = {
  key: string; kind: "ra" | "pack" | "ms" | "cpp"; id: number; step: "countersign" | "review";
  title: string; sub: string; high: boolean; hubPath: string;
};

/** Jobs and offers waiting for a director's approval at a company I approve for. */
async function recruitment(v: Who) {
  const limit = v.role === "admin" ? null : await companyLimit(v.id);
  const me = { userId: v.id, role: v.role };
  const companies = (await prisma.recCompany.findMany({ select: { id: true, code: true, name: true, entityId: true, approverIds: true } }))
    .filter(c => limit === null || (c.entityId != null && limit.includes(c.entityId)))
    .filter(c => canApprove(me, parseIds(c.approverIds)));
  if (!companies.length) return { can: false, jobs: [], offers: [] };
  const ids = companies.map(c => c.id);
  const [jobs, offers] = await Promise.all([
    prisma.recJob.findMany({
      where: { companyId: { in: ids }, approval: "pending", status: "open" }, orderBy: { askedAt: "asc" }, take: 50,
      select: { id: true, title: true, team: true, location: true, employmentType: true, salary: true, hours: true, numberToHire: true, closingDate: true, budgeted: true, advert: true, askedById: true, askedAt: true, hiringManagerId: true, company: { select: { code: true, name: true } } },
    }),
    prisma.recOffer.findMany({
      where: { status: "pending", applicant: { job: { companyId: { in: ids } } } }, orderBy: { askedAt: "asc" }, take: 50,
      select: { id: true, jobTitle: true, salary: true, hours: true, startDate: true, probation: true, askedById: true, askedAt: true, applicant: { select: { id: true, name: true, job: { select: { title: true, company: { select: { code: true, name: true } } } } } } },
    }),
  ]);
  const want = [...new Set([...jobs.flatMap(j => [j.askedById, j.hiringManagerId]), ...offers.map(o => o.askedById)].filter((n): n is number => !!n))];
  const names = new Map((want.length ? await prisma.user.findMany({ where: { id: { in: want } }, select: { id: true, name: true } }) : []).map(u => [u.id, u.name]));
  return {
    can: true,
    jobs: jobs.map(j => ({
      id: j.id, title: j.title, company: j.company.name, code: j.company.code,
      details: [j.team, j.location, j.employmentType].filter(Boolean).join(" · ") || null,
      salary: j.salary, hours: j.hours, numberToHire: j.numberToHire, closingDate: iso(j.closingDate), budgeted: j.budgeted,
      advert: j.advert ? j.advert.slice(0, 1500) : null,
      askedBy: j.askedById ? names.get(j.askedById) ?? null : null, hiringManager: j.hiringManagerId ? names.get(j.hiringManagerId) ?? null : null, askedAt: iso(j.askedAt),
    })),
    offers: offers.map(o => ({
      id: o.id, applicantId: o.applicant.id, name: o.applicant.name, jobTitle: o.jobTitle, job: o.applicant.job.title,
      company: o.applicant.job.company.name, code: o.applicant.job.company.code,
      salary: o.salary, hours: o.hours, startDate: iso(o.startDate), probation: o.probation,
      askedBy: o.askedById ? names.get(o.askedById) ?? null : null, askedAt: iso(o.askedAt),
    })),
  };
}

/** Staffing costers sent to me (at PSG) to sign off: what was sent, totalled by department. */
async function costers(v: Who) {
  const rows = await prisma.staffingCoster.findMany({
    where: { status: "sent", route: "psg", approverId: v.id }, orderBy: { sentAt: "asc" }, take: 50,
    select: { id: true, name: true, sentAt: true, sentContent: true, content: true, productionId: true, production: { select: { name: true } }, createdBy: { select: { name: true } } },
  });
  return rows.map(c => {
    const content = parseContent(c.sentContent ?? c.content);
    const t = costerTotals(content);
    const dates = content.days.map(d => d.date).filter((d): d is string => !!d).sort();
    return {
      id: c.id, name: c.name, show: c.production.name, productionId: c.productionId, sentBy: c.createdBy?.name ?? null, sentAt: iso(c.sentAt),
      total: t.total, days: content.days.length, people: content.rows.length, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null,
      departments: t.departments.filter(d => d.total || d.days).map(d => ({ name: d.name, days: d.days, total: d.total })),
      notes: content.notes,
    };
  });
}

/** H&S sign-offs waiting on me, by the same rules as each sign-off route. */
async function hsSignOffs(v: Who): Promise<HsSignItem[]> {
  const access = await hsAccess(v.id, v.role);
  const who = { userId: v.id, admin: access.admin, hsEditor: false };
  const out: HsSignItem[] = [];
  const bands = await hsBands();

  // Risk assessments signed by the assessor, waiting for someone else to countersign (company RAs, as Home lists them)
  const ras = await prisma.hsRiskAssessment.findMany({
    where: { status: { in: ["draft", "current"] }, assessedAt: { not: null }, counterAt: null, packId: null, library: false, NOT: { assessedById: v.id } },
    select: { id: true, ref: true, title: true, status: true, assessedName: true, companyId: true, company: { select: { name: true } }, hazards: { select: { hazard: true, likelihood: true, severity: true, revisedLikelihood: true, revisedSeverity: true } } },
    take: 100,
  });
  for (const ra of ras) {
    if (!canEdit(access, ra.companyId)) continue;
    const high = stillHigh(ra.hazards as unknown as HazardRow[], bands);
    if (high && !access.admin) continue;
    out.push({ key: `ra${ra.id}`, kind: "ra", id: ra.id, step: "countersign", title: `${ra.ref} ${ra.title}`, sub: `${ra.company.name} · ${ra.status === "current" ? "signed on paper" : `signed by ${ra.assessedName ?? "the assessor"}`}`, high, hubPath: `/health-safety/risk-assessments/${ra.id}` });
  }

  // A show's pack, its method statements and its CPPs: review (competent person or an H&S lead), then a director countersigns
  const packWho = (p: { companyId: number }) => ({ ...who, hsEditor: canEdit(access, p.companyId) });
  const PACK = { id: true, companyId: true, competentUserId: true, productionId: true, production: { select: { name: true } } } as const;
  const [packs, methods, cpps] = await Promise.all([
    prisma.hsShowPack.findMany({ where: { writtenAt: { not: null }, counterAt: null }, select: { ...PACK, reviewedAt: true, writtenName: true } }),
    prisma.hsMethodStatement.findMany({ where: { writtenAt: { not: null }, counterAt: null }, select: { id: true, number: true, title: true, reviewedAt: true, pack: { select: PACK } } }),
    prisma.hsCpp.findMany({ where: { clientAt: { not: null }, counterAt: null }, select: { id: true, venueName: true, version: true, reviewedAt: true, pack: { select: PACK } } }),
  ]);
  const step = (reviewedAt: Date | null, pack: { companyId: number; competentUserId: number | null }): HsSignItem["step"] | null => {
    const w = packWho(pack);
    if (!reviewedAt) return canStep("reviewed", w, pack) ? "review" : null;
    return canStep("countersign", w, pack) ? "countersign" : null;
  };
  for (const p of packs) {
    const s = step(p.reviewedAt, p);
    if (s) out.push({ key: `pack${p.id}`, kind: "pack", id: p.id, step: s, title: `${p.production.name}: H&S pack`, sub: s === "review" ? `Marked written${p.writtenName ? ` by ${p.writtenName}` : ""}` : "Reviewed", high: false, hubPath: `/productions/${p.productionId}?section=hs` });
  }
  for (const m of methods) {
    const s = step(m.reviewedAt, m.pack);
    if (s) out.push({ key: `ms${m.id}`, kind: "ms", id: m.id, step: s, title: `${m.pack.production.name}: MS ${m.number} ${m.title}`, sub: s === "review" ? "Marked written" : "Reviewed", high: false, hubPath: `/health-safety/method-statements/${m.id}` });
  }
  for (const c of cpps) {
    const s = step(c.reviewedAt, c.pack);
    if (s) out.push({ key: `cpp${c.id}`, kind: "cpp", id: c.id, step: s, title: `${c.pack.production.name}: CPP for ${c.venueName} (v${c.version})`, sub: s === "review" ? "Signed for the client" : "Reviewed", high: false, hubPath: `/health-safety/cpps/${c.id}` });
  }
  return out;
}

/** Stage 7j's lists for the Approve tab (added to the stage 5 ones). */
export async function moreApprovals(v: Who) {
  const [rec, cost, hs] = await Promise.all([recruitment(v), costers(v), hsSignOffs(v)]);
  return {
    can: { recruitment: rec.can, costers: cost.length > 0 || (await prisma.staffingCoster.count({ where: { approverId: v.id } })) > 0, hs: hs.length > 0 },
    jobs: rec.jobs, offers: rec.offers, costers: cost, hs,
  };
}
