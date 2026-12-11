// Approvals (11 Dec 2026): everything waiting for the signed-in person to approve or sign off, from
// every part of the Hub, in one list. Each line links to where it's done; approving happens there,
// with that section's own checks. Same rules as each section's own list (and the phone app's Approve tab).
import { prisma } from "@/lib/prisma";
import { approveLists, type Viewer } from "@/lib/staffApp";
import { hsOverview } from "@/lib/hsOverview";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { canApprove, parseIds } from "@/lib/recruitmentCore";
import { companyLimit } from "@/lib/companyScope";
import { isHsSignOff } from "@/lib/approvalsCore";

export type ApprovalItem = { text: string; detail: string | null; href: string };
export type ApprovalGroup = { key: string; title: string; href: string; items: ApprovalItem[] };

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null);
const join = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(" · ") || null;


export async function approvalsFor(v: Viewer): Promise<{ groups: ApprovalGroup[]; total: number }> {
  const limit = v.role === "admin" ? null : await companyLimit(v.id);
  const [lists, hs, access, recCompanies] = await Promise.all([
    approveLists(v),
    hsOverview({ userId: v.id, role: v.role, limit, code: null, allNeeds: true }).catch(() => null),
    hsAccess(v.id, v.role),
    prisma.recCompany.findMany({ select: { id: true, code: true, entityId: true, approverIds: true } }),
  ]);

  // Recruitment: jobs and offers waiting for a named approver (admins when none are named)
  const mine = recCompanies.filter(c => (limit === null || (c.entityId != null && limit.includes(c.entityId))) && canApprove({ userId: v.id, role: v.role }, parseIds(c.approverIds)));
  const code = new Map(recCompanies.map(c => [c.id, c.code]));
  const [jobs, offers] = mine.length ? await Promise.all([
    prisma.recJob.findMany({ where: { companyId: { in: mine.map(c => c.id) }, status: "open", approval: "pending" }, select: { id: true, title: true, companyId: true }, orderBy: { id: "asc" } }),
    prisma.recOffer.findMany({ where: { status: "pending", applicant: { job: { companyId: { in: mine.map(c => c.id) } } } }, select: { jobTitle: true, salary: true, applicant: { select: { id: true, name: true, job: { select: { companyId: true } } } } }, orderBy: { askedAt: "asc" } }),
  ]) : [[], []];

  // Show H&S packs: written and waiting for review (the competent person or an H&S editor), or reviewed and waiting for a director
  const packs = await prisma.hsShowPack.findMany({
    where: { writtenAt: { not: null }, counterAt: null, production: { archived: false, ...(limit ? { entityId: { in: limit } } : {}) } },
    select: { companyId: true, competentUserId: true, reviewedAt: true, writtenName: true, production: { select: { id: true, name: true } } },
  });
  const packItems: ApprovalItem[] = [];
  for (const p of packs) {
    const href = `/productions/${p.production.id}?section=hs`;
    if (!p.reviewedAt && (canEdit(access, p.companyId) || p.competentUserId === v.id)) packItems.push({ text: `Review the H&S pack: ${p.production.name}`, detail: p.writtenName ? `Written by ${p.writtenName}` : null, href });
    else if (p.reviewedAt && v.role === "admin") packItems.push({ text: `Countersign the H&S pack: ${p.production.name}`, detail: "Reviewed, waiting for a director", href });
  }

  const groups: ApprovalGroup[] = [
    { key: "invoices", title: "Supplier invoices", href: "/approve-invoices", items: lists.invoices.map(r => ({ text: `${r.party}${r.reference ? ` ${r.reference}` : ""}: ${gbp(r.gross)}`, detail: join(r.forWhat, r.dueDate && `due ${day(r.dueDate)}`), href: "/approve-invoices" })) },
    { key: "pos", title: "Purchase orders", href: "/finance?tab=pos", items: lists.pos.map(p => ({ text: `${p.number}: ${p.supplier}, ${gbp(p.total)}`, detail: join(p.for, p.raisedBy && `raised by ${p.raisedBy}`), href: "/finance?tab=pos" })) },
    { key: "expenses", title: "Staff expenses", href: "/finance?tab=expenses", items: lists.expenses.map(e => ({ text: `${e.description}: ${gbp(e.gross)}`, detail: join(e.who, e.for), href: "/finance?tab=expenses" })) },
    { key: "crewExpenses", title: "Crew expenses", href: "/crew-expenses", items: lists.crewExpenses.map(e => ({ text: `${e.who}: ${e.description}, ${gbp(e.amount)}`, detail: join(e.for, day(e.date)), href: "/crew-expenses" })) },
    { key: "times", title: "Crew worked times", href: "/crew/bookings", items: lists.times.map(t => ({ text: t.name, detail: join(t.queried.length > 0 && `${t.queried.length} queried`, t.agreed > 0 && `${t.agreed} agreed, waiting for you`, t.toCheck > 0 && `${t.toCheck} to check`), href: `/crew/bookings/${t.planId}` })) },
    { key: "leave", title: "Holiday and leave", href: "/leave?tab=approve", items: lists.leave.map(r => ({ text: `${r.who}: ${r.kind.toLowerCase()}, ${r.when}`, detail: `${r.days} day${r.days === 1 ? "" : "s"}${r.left != null ? ` · ${r.left} days left` : ""}`, href: "/leave?tab=approve" })) },
    { key: "recruitment", title: "Recruitment", href: "/recruitment", items: [
      ...jobs.map(j => ({ text: `New job: ${j.title} (${code.get(j.companyId)})`, detail: "Approve it before it's advertised", href: `/recruitment/jobs/${j.id}` })),
      ...offers.map(o => ({ text: `Offer: ${o.applicant.name}, ${o.jobTitle} (${code.get(o.applicant.job.companyId)})`, detail: o.salary, href: `/recruitment/applicants/${o.applicant.id}` })),
    ] },
    { key: "hs", title: "Health & Safety sign-offs", href: "/health-safety", items: [
      ...packItems,
      ...(hs?.needs ?? []).filter(n => isHsSignOff(n.what)).map(n => ({ text: n.what, detail: n.detail || null, href: n.href })),
    ] },
  ];
  const shown = groups.filter(g => g.items.length);
  return { groups: shown, total: shown.reduce((a, g) => a + g.items.length, 0) };
}
