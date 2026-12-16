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
import { icLink, icToApprove } from "@/lib/intercompanyMonths";
import { monthName } from "@/lib/intercompanyCore";
import { checksWaitingFor } from "@/lib/assetChecks";
import { softwareWaitingFor } from "@/lib/software";
import { careWaitingFor } from "@/lib/assetCare";
import { outsWaitingFor } from "@/lib/assetOuts";
import { movesWaitingFor } from "@/lib/assetMoves";
import { countWaitingFor } from "@/lib/assetCount";
import { sageWaitingFor } from "@/lib/assetSage";
import { takesWaitingFor } from "@/lib/twsMaterialsApprovers";

/** submittedAt: when it was made or sent in; requestedAt: when approval was (last) asked for, if known (ISO). */
export type ApprovalItem = { text: string; detail: string | null; href: string; submittedAt: string | null; requestedAt: string | null };
export type ApprovalGroup = { key: string; title: string; href: string; items: ApprovalItem[] };

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null);
const join = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(" · ") || null;


export async function approvalsFor(v: Viewer): Promise<{ groups: ApprovalGroup[]; total: number }> {
  const limit = v.role === "admin" ? null : await companyLimit(v.id);
  const [lists, hs, access, recCompanies, icMonths, assetChecks, toSign, software, care, kitOut, moves, stockCheck, assetSage, takes] = await Promise.all([
    approveLists(v),
    hsOverview({ userId: v.id, role: v.role, limit, code: null, allNeeds: true }).catch(() => null),
    hsAccess(v.id, v.role),
    prisma.recCompany.findMany({ select: { id: true, code: true, entityId: true, approverIds: true } }),
    icToApprove(v.id).catch(() => []),
    checksWaitingFor(v.id, v.role).catch(() => []), // Assets stage 2 (15 Dec 2026)
    // Assets stage 3: kit issued to them that they haven't signed for yet
    prisma.assetIssue.findMany({ where: { userId: v.id, returnedAt: null, signedAt: null, cage: false }, select: { issuedAt: true, asset: { select: { number: true, name: true } } }, orderBy: { issuedAt: "asc" } }).catch(() => []),
    softwareWaitingFor(v.id, v.role).catch(() => []), // Assets stage 6: renewals and leavers' seats
    careWaitingFor(v.id, v.role).catch(() => []), // Assets stage 7: disposals, lost or stolen, close in Sage
    outsWaitingFor(v.id).catch(() => []), // Assets stage 8: company kit not back from a get-out
    movesWaitingFor(v.id, v.role).catch(() => []), // Assets stage 8: moves to approve, Sage to update
    countWaitingFor(v.id, v.role).catch(() => []), // Assets stage 9: missing in the stock check, March reminder
    sageWaitingFor(v.id, v.role).catch(() => []), // Assets stage 10: kit bought on a bill to add; Sage refs to add
    takesWaitingFor(v.id, v.role).catch(() => []), // 16 Dec 2026: TWS stock takes sent for checking
  ]);

  // When each was asked for (the phone app's lists don't carry it)
  const ids = <T extends { id: number }>(xs: T[]) => xs.map(x => x.id);
  const [invAt, poAt, expAt, crewExpAt, leaveAt] = await Promise.all([
    prisma.companyInvoice.findMany({ where: { id: { in: ids(lists.invoices) } }, select: { id: true, createdAt: true, approvalAskedAt: true } }),
    prisma.purchaseOrder.findMany({ where: { id: { in: ids(lists.pos) } }, select: { id: true, createdAt: true, approvalAskedAt: true } }),
    prisma.productionExpense.findMany({ where: { id: { in: ids(lists.expenses) } }, select: { id: true, createdAt: true } }),
    prisma.crewExpense.findMany({ where: { id: { in: ids(lists.crewExpenses) } }, select: { id: true, createdAt: true } }),
    prisma.leaveRequest.findMany({ where: { id: { in: ids(lists.leave) } }, select: { id: true, createdAt: true } }),
  ]);
  // Each one's two dates: made or sent in, and approval (last) asked for (the same unless it was asked again)
  const when = (rows: { id: number; createdAt: Date; approvalAskedAt?: Date | null }[]) => {
    const m = new Map(rows.map(r => [r.id, { submittedAt: r.createdAt.toISOString(), requestedAt: (r.approvalAskedAt ?? r.createdAt).toISOString() }]));
    return (id: number) => m.get(id) ?? { submittedAt: null, requestedAt: null };
  };
  const inv = when(invAt), po = when(poAt), exp = when(expAt), cexp = when(crewExpAt), lv = when(leaveAt);
  const same = (at: string | null) => ({ submittedAt: at, requestedAt: at });

  // Recruitment: jobs and offers waiting for a named approver (admins when none are named)
  const mine = recCompanies.filter(c => (limit === null || (c.entityId != null && limit.includes(c.entityId))) && canApprove({ userId: v.id, role: v.role }, parseIds(c.approverIds)));
  const code = new Map(recCompanies.map(c => [c.id, c.code]));
  const [jobs, offers] = mine.length ? await Promise.all([
    prisma.recJob.findMany({ where: { companyId: { in: mine.map(c => c.id) }, status: "open", approval: "pending" }, select: { id: true, title: true, companyId: true, askedAt: true, createdAt: true }, orderBy: { id: "asc" } }),
    prisma.recOffer.findMany({ where: { status: "pending", applicant: { job: { companyId: { in: mine.map(c => c.id) } } } }, select: { jobTitle: true, salary: true, askedAt: true, createdAt: true, applicant: { select: { id: true, name: true, job: { select: { companyId: true } } } } }, orderBy: { askedAt: "asc" } }),
  ]) : [[], []];

  // Staffing costers sent to them at PSG to sign off (16 Dec 2026: were only on the phone app's Approve tab)
  const costers = await prisma.staffingCoster.findMany({
    where: { status: "sent", route: "psg", approverId: v.id }, orderBy: { sentAt: "asc" }, take: 50,
    select: { id: true, name: true, sentAt: true, createdAt: true, productionId: true, production: { select: { name: true } }, createdBy: { select: { name: true } } },
  });

  // Show H&S packs: written and waiting for review (the competent person or an H&S editor), or reviewed and waiting for a director
  const packs = await prisma.hsShowPack.findMany({
    where: { writtenAt: { not: null }, counterAt: null, production: { archived: false, ...(limit ? { entityId: { in: limit } } : {}) } },
    select: { companyId: true, competentUserId: true, writtenAt: true, reviewedAt: true, writtenName: true, production: { select: { id: true, name: true } } },
  });
  const packItems: ApprovalItem[] = [];
  for (const p of packs) {
    const href = `/productions/${p.production.id}?section=hs`;
    if (!p.reviewedAt && (canEdit(access, p.companyId) || p.competentUserId === v.id)) packItems.push({ text: `Review the H&S pack: ${p.production.name}`, detail: p.writtenName ? `Written by ${p.writtenName}` : null, href, ...same(p.writtenAt?.toISOString() ?? null) });
    else if (p.reviewedAt && v.role === "admin") packItems.push({ text: `Countersign the H&S pack: ${p.production.name}`, detail: "Reviewed, waiting for a director", href, ...same(p.reviewedAt.toISOString()) });
  }

  // H&S sign-offs: a risk assessment's countersign waits from when it was assessed, read-and-sign from when it was countersigned
  const hsNeeds = (hs?.needs ?? []).filter(n => isHsSignOff(n.what));
  const raId = (href: string) => Number(/\/risk-assessments\/(\d+)/.exec(href)?.[1] ?? NaN);
  const ras = await prisma.hsRiskAssessment.findMany({ where: { id: { in: hsNeeds.map(n => raId(n.href)).filter(Number.isInteger) } }, select: { id: true, assessedAt: true, counterAt: true } });
  const raAt = new Map(ras.map(r => [r.id, r]));
  const hsAt = (n: { what: string; href: string; at: string | null }) => {
    const r = raAt.get(raId(n.href));
    if (r) return (n.what.startsWith("Countersign") ? r.assessedAt : r.counterAt)?.toISOString() ?? null;
    return n.what.startsWith("Sign the toolbox talk") ? n.at : null; // the day the talk was given
  };

  const groups: ApprovalGroup[] = [
    { key: "invoices", title: "Supplier invoices", href: "/approve-invoices", items: lists.invoices.map(r => ({ text: `${r.party}${r.reference ? ` ${r.reference}` : ""}: ${gbp(r.gross)}`, detail: join(r.forWhat, r.dueDate && `due ${day(r.dueDate)}`), href: "/approve-invoices", ...inv(r.id) })) },
    { key: "pos", title: "Purchase orders", href: "/finance?tab=pos", items: lists.pos.map(p => ({ text: `${p.number}: ${p.supplier}, ${gbp(p.total)}`, detail: join(p.for, p.raisedBy && `raised by ${p.raisedBy}`), href: "/finance?tab=pos", ...po(p.id) })) },
    { key: "expenses", title: "Staff expenses", href: "/finance?tab=expenses", items: lists.expenses.map(e => ({ text: `${e.description}: ${gbp(e.gross)}`, detail: join(e.who, e.for), href: "/finance?tab=expenses", ...exp(e.id) })) },
    { key: "crewExpenses", title: "Crew expenses", href: "/crew-expenses", items: lists.crewExpenses.map(e => ({ text: `${e.who}: ${e.description}, ${gbp(e.amount)}`, detail: join(e.for, day(e.date)), href: "/crew-expenses", ...cexp(e.id) })) },
    { key: "times", title: "Crew worked times", href: "/crew/bookings", items: lists.times.map(t => ({ text: t.name, detail: join(t.queried.length > 0 && `${t.queried.length} queried`, t.agreed > 0 && `${t.agreed} agreed, waiting for you`, t.toCheck > 0 && `${t.toCheck} to check`), href: `/crew/bookings/${t.planId}`, ...same(null) })) },
    { key: "leave", title: "Holiday and leave", href: "/leave?tab=approve", items: lists.leave.map(r => ({ text: `${r.who}: ${r.kind.toLowerCase()}, ${r.when}`, detail: `${r.days} day${r.days === 1 ? "" : "s"}${r.left != null ? ` · ${r.left} days left` : ""}`, href: "/leave?tab=approve", ...lv(r.id) })) },
    { key: "recruitment", title: "Recruitment", href: "/recruitment", items: [
      ...jobs.map(j => ({ text: `New job: ${j.title} (${code.get(j.companyId)})`, detail: "Approve it before it's advertised", href: `/recruitment/jobs/${j.id}`, submittedAt: j.createdAt.toISOString(), requestedAt: (j.askedAt ?? j.createdAt).toISOString() })),
      ...offers.map(o => ({ text: `Offer: ${o.applicant.name}, ${o.jobTitle} (${code.get(o.applicant.job.companyId)})`, detail: o.salary, href: `/recruitment/applicants/${o.applicant.id}`, submittedAt: o.createdAt.toISOString(), requestedAt: (o.askedAt ?? o.createdAt).toISOString() })),
    ] },
    { key: "costers", title: "Staffing costers", href: "/productions", items: costers.map(c => ({ text: `${c.production.name}: ${c.name}`, detail: c.createdBy?.name ? `Sent by ${c.createdBy.name}` : null, href: `/productions/${c.productionId}/costers/${c.id}`, submittedAt: c.createdAt.toISOString(), requestedAt: (c.sentAt ?? c.createdAt).toISOString() })) },
    // Inter-company charges (stage 4, 11 Dec 2026): months waiting for one of a company's named approvers
    { key: "intercompany", title: "Inter-company charges", href: "/intercompany", items: icMonths.map(m => ({ text: `${monthName(m.month)}: approve for ${m.company}`, detail: m.net, href: icLink(m.month, m.partner), ...same(m.draftedAt.toISOString()) })) },
    // Assets stage 2 (15 Dec 2026): overdue or failed checks on company kit, for that company's keepers (admins when none)
    { key: "assetChecks", title: "Asset checks", href: "/assets/checks", items: assetChecks.map(l => ({ text: `${l.name} ${l.status === "failed" ? "failed" : "overdue"}: ${l.number} ${l.asset}`, detail: join(l.company, l.location, l.status === "failed" ? "don't use it until it passes" : l.due && `due ${day(l.due.slice(0, 10))}`), href: `/assets/${encodeURIComponent(l.number)}`, ...same(l.due ?? l.last) })) },
    { key: "kitNotBack", title: "Company kit not back from a show", href: "/assets/out", items: kitOut.map(x => ({ text: x.text, detail: x.detail, href: x.href, ...same(x.at) })) },
    { key: "assetSage", title: "Assets bought through Sage", href: "/assets/sage", items: assetSage.map(x => ({ text: x.text, detail: x.detail, href: x.href, ...same(x.at) })) },
    { key: "stockTakes", title: "Stock takes to check and finish", href: takes[0]?.href ?? "/approvals", items: takes.map(x => ({ text: x.text, detail: x.detail, href: x.href, ...same(x.at) })) },
    { key: "stockCheck", title: "Asset stock check", href: "/assets/count", items: stockCheck.map(x => ({ text: x.text, detail: x.detail, href: x.href, ...same(x.at) })) },
    { key: "assetMoves", title: "Kit moving to or from Assets", href: "/assets/out#moves", items: moves.map(x => ({ text: x.text, detail: x.detail, href: x.href, ...same(x.at) })) },
    { key: "assetCare", title: "Asset disposals and losses", href: "/assets", items: care.map(x => ({ text: x.text, detail: x.detail, href: x.href, ...same(x.at) })) },
    { key: "software", title: "Software renewals and seats", href: "/assets/software", items: software.map(x => ({ text: x.text, detail: x.detail, href: "/assets/software", ...same(x.at) })) },
    { key: "assetSign", title: "Sign for your kit", href: "/assets/mine", items: toSign.map(i => ({ text: `Sign for ${i.asset.number} ${i.asset.name}`, detail: "Read the use policy and sign", href: "/assets/mine", ...same(i.issuedAt.toISOString()) })) },
    { key: "hs", title: "Health & Safety sign-offs", href: "/health-safety", items: [
      ...packItems,
      ...hsNeeds.map(n => ({ text: n.what, detail: n.detail || null, href: n.href, ...same(hsAt(n)) })),
    ] },
  ];
  // Oldest request first in each kind (ones with no date last)
  for (const g of groups) g.items.sort((a, b) => (a.requestedAt ?? "9").localeCompare(b.requestedAt ?? "9"));
  const shown = groups.filter(g => g.items.length);
  return { groups: shown, total: shown.reduce((a, g) => a + g.items.length, 0) };
}
