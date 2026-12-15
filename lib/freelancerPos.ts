// Send for PO (8 Dec 2026, Toby): a PM can ask Finance for a freelancer's PO before confirming them
// ("Send for PO" on Pick people). Every PSG PO now waits for Finance, so a PO raised or changed here
// goes to Finance to approve; once approved the booking shows "PO approved: ready to confirm" and the
// freelancer is told (they can invoice only against an approved PO).
// Replacing TeamTrack, stage 4b part 4 (7 Dec 2026): freelancer POs on the server. Toby's answer:
// one PO per freelancer per job, raised automatically when they're confirmed, updated if their days
// change. The PO is raised in the PM's name and approved (confirming the booking was the approval);
// it's for the company paying for the job and on the job's costs when the booking is for a job.
// Freelancers see their POs in the crew app and upload their invoice against one: it becomes a
// purchase invoice for the PM to approve, checked against what's left on the PO.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { readPlan } from "@/lib/crewPlanCore";
import { rateFor } from "@/lib/crewPayCardCore";
import { FILLS, readIds } from "@/lib/crewPickCore";
import { submitStatus, tellFinanceOfPo } from "@/lib/purchaseOrders";
import { freelancerPoLines, sameLines, checkAgainstPo, quotedDayUnits } from "@/lib/freelancerPoCore";
import { saveFile } from "@/lib/storage";
import { logInvoice } from "@/lib/invoiceHistory";
import { askForApproval, ownerOfPo } from "@/lib/purchaseApproval";
import { dueFrom } from "@/lib/invoiceParties";

/** Booked and going ahead: these places get a PO. */
export const PO_STATUSES = ["confirmed", "sheet_sent", "times_confirmed"];
export const INVOICE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"];
export const INVOICE_MAX = 10 * 1024 * 1024;

type EntityRefs = { entityId: number | null; hire: { entityId: number } | null; job: { entityId: number | null } | null; production: { entityId: number | null } | null };
const planEntity = (p: EntityRefs) => p.entityId ?? p.hire?.entityId ?? p.job?.entityId ?? p.production?.entityId ?? null;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The supplier record for a crew member (made if they haven't one). */
export async function supplierFor(crewId: number, note: string) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true, email: true, phone: true, supplierId: true, workerType: true } });
  if (!c) return null;
  if (c.supplierId) return c.supplierId;
  const s = await prisma.supplier.create({ data: { name: c.name, category: c.workerType === "freelancer" ? "freelancer" : "contractor", email: c.email, phone: c.phone, notes: note } });
  await prisma.crew.update({ where: { id: c.id }, data: { supplierId: s.id } });
  return s.id;
}

/** What's been invoiced against each PO (purchase invoices not voided). */
export async function invoicedOn(poIds: number[]) {
  const rows = poIds.length ? await prisma.companyInvoice.findMany({ where: { purchaseOrderId: { in: poIds }, type: "purchase", status: { not: "void" } }, select: { id: true, purchaseOrderId: true, netAmount: true } }) : [];
  const m = new Map<number, number>();
  // Labour only (11 Dec 2026): expenses on an emailed invoice went to Crew expenses, not the PO
  const emailed = rows.length ? await prisma.emailedInvoice.findMany({ where: { companyInvoiceId: { in: rows.map(r => r.id) } }, select: { companyInvoiceId: true, crewExpenses: { select: { amount: true } } } }) : [];
  const exp = new Map(emailed.map(e => [e.companyInvoiceId!, e.crewExpenses.reduce((a, c) => a + c.amount, 0)]));
  for (const r of rows) m.set(r.purchaseOrderId!, r2((m.get(r.purchaseOrderId!) ?? 0) + r.netAmount - (exp.get(r.id) ?? 0)));
  return m;
}

/**
 * Bring a booking's freelancer POs up to date: raise one for each freelancer confirmed on it, change
 * its lines if their days or rate changed, cancel it when they're no longer on it. A PO that's been
 * invoiced against isn't changed (the PM is told instead).
 */
export async function syncFreelancerPos(planId: number, opts: { ask?: number[] } = {}) {
  const plan = await prisma.crewPlan.findUnique({
    where: { id: planId },
    select: { id: true, name: true, status: true, content: true, isTemplate: true, pmId: true, createdById: true, jobId: true, entityId: true, hireId: true, hire: { select: { entityId: true } }, job: { select: { entityId: true } }, production: { select: { entityId: true } } },
  });
  if (!plan || plan.isTemplate) return { raised: 0, changed: 0, cancelled: 0 };
  const content = readPlan(plan.content);
  const allPicks = plan.status === "cancelled" ? [] : await prisma.crewPlanPick.findMany({ where: { planId, status: { in: FILLS }, crew: { workerType: "freelancer" } }, select: { roleId: true, dayIds: true, crewId: true, status: true } });
  const existing = await prisma.purchaseOrder.findMany({ where: { crewPlanId: planId }, select: { id: true, number: true, crewId: true, status: true, cancelledByHandAt: true, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitCost: true } } } });
  // Who gets a PO: everyone confirmed, plus anyone still on the job (quote or pencil) the PM has sent
  // for a PO, now or before
  const asked = new Set([...(opts.ask ?? []), ...existing.filter(p => p.status !== "cancelled").map(p => p.crewId!)]);
  const booked = new Set(allPicks.filter(k => PO_STATUSES.includes(k.status)).map(k => k.crewId!));
  const picks = allPicks.filter(k => booked.has(k.crewId!) ? PO_STATUSES.includes(k.status) : asked.has(k.crewId!));
  const invoiced = await invoicedOn(existing.map(p => p.id));
  // A crew job from a quote: each day is paid as its "× days" on the quote (11 Dec 2026)
  // (15 Dec 2026: every day of each crew line, from its first day as the quote works it out)
  const hire = plan.hireId ? await prisma.rentalHire.findUnique({ where: { id: plan.hireId }, select: { outDate: true, sections: { select: { id: true, outDate: true } }, charges: { where: { crewRole: { not: null } }, orderBy: { sortOrder: "asc" }, select: { crewRole: true, crewDate: true, crewDays: true, crewDayUnits: true, crewUnit: true, sectionId: true } } } }) : null;
  const unitsOf = quotedDayUnits((hire?.charges ?? []).filter(c => c.crewUnit !== "hour").map(c => ({ ...c,
    first: (c.crewDate ?? hire!.sections.find(s => s.id === c.sectionId)?.outDate ?? hire!.outDate).toISOString().slice(0, 10) })));
  const card = await prisma.crewPayRate.findMany({ select: { position: true, dayRate: true, halfDayRate: true, hourRate: true, overtimeAfter: true, overtimeRate: true, minHours: true, notes: true } });
  const byId = plan.pmId ?? plan.createdById;
  const entityId = planEntity(plan);
  const out = { raised: 0, changed: 0, cancelled: 0 };

  const crewIds = [...new Set(picks.map(k => k.crewId!))];
  for (const crewId of crewIds) {
    const person = await prisma.crew.findUnique({ where: { id: crewId }, select: { name: true, userId: true, personRates: { select: { position: true, dayRate: true, halfDayRate: true, hourRate: true, notes: true } } } });
    if (!person) continue;
    const want = freelancerPoLines(content, picks.filter(k => k.crewId === crewId).map(k => ({ roleId: k.roleId, dayIds: readIds(k.dayIds) })), role => {
      const r = rateFor(role, person.personRates, card);
      return r && r.dayRate > 0 ? { dayRate: r.dayRate, halfDayRate: r.halfDayRate } : null;
    }, unitsOf);
    if (!want.lines.length) continue;
    const po = existing.find(p => p.crewId === crewId);
    // Cancelled by hand (11 Dec 2026): stays cancelled until the PM sends them for a PO again
    if (po && po.status === "cancelled" && po.cancelledByHandAt && !opts.ask?.includes(crewId)) continue;
    const notes = `Freelancer PO: ${person.name} on ${plan.name}. ${booked.has(crewId) ? "Raised when they were confirmed." : "Sent for a PO before confirming them."}${want.noRate.length ? ` ${want.noRate.length} day${want.noRate.length === 1 ? "" : "s"} have no rate yet.` : ""}`;
    const status = await submitStatus(entityId, want.total); // PSG: waits for Finance (8 Dec 2026)
    const approved = status === "approved" ? { approvedById: byId, approvedAt: new Date() } : { approvedById: null, approvedAt: null };
    if (!po) {
      const supplierId = await supplierFor(crewId, "Freelancer: made by a freelancer PO");
      const { newNumber, retryOnNumberClash } = await import("@/lib/quoteData");
      const made = await retryOnNumberClash(async () => prisma.purchaseOrder.create({
        data: { number: await newNumber("PO"), entityId, jobId: plan.jobId, supplierId, supplierName: person.name, status, notes, raisedById: byId, ...approved, crewPlanId: plan.id, crewId, lines: { create: want.lines } },
        select: { id: true, number: true },
      }));
      out.raised++;
      if (status === "awaiting_approval") await tellFinanceOfPo(made.id).catch(() => null);
      else if (person.userId) await notify([person.userId], { kind: "crew_booking", title: `Your purchase order ${made.number}: £${want.total.toFixed(2)} for ${plan.name}`, body: "Send your invoice against it in the crew app, under Earnings.", link: "/crew-app/earnings" }).catch(() => null);
      continue;
    }
    if (po.status !== "cancelled" && sameLines(po.lines, want.lines)) continue;
    if ((invoiced.get(po.id) ?? 0) > 0) {
      if (byId) await notify([byId], { kind: "crew_booking", title: `${person.name}'s days on ${plan.name} changed after they invoiced ${po.number}`, body: "The PO hasn't been changed: check their invoice against the new days.", link: `/crew/bookings/${plan.id}` }).catch(() => null);
      continue;
    }
    await prisma.$transaction([
      prisma.purchaseOrderLine.deleteMany({ where: { poId: po.id } }),
      prisma.purchaseOrder.update({ where: { id: po.id }, data: { status, ...approved, sentBackNote: null, cancelledByHandAt: null, notes, entityId, jobId: plan.jobId, lines: { create: want.lines } } }),
    ]);
    out.changed++;
    if (status === "awaiting_approval") await tellFinanceOfPo(po.id).catch(() => null);
    else if (person.userId) await notify([person.userId], { kind: "crew_booking", title: `Purchase order ${po.number} updated: £${want.total.toFixed(2)} for ${plan.name}`, body: "Your days changed, so the PO has too.", link: "/crew-app/earnings" }).catch(() => null);
  }
  // No longer on the job
  for (const po of existing.filter(p => p.status !== "cancelled" && !crewIds.includes(p.crewId!))) {
    if ((invoiced.get(po.id) ?? 0) > 0) continue;
    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "cancelled" } });
    out.cancelled++;
  }
  return out;
}

/** Sync without failing the request that changed the booking. */
export const syncFreelancerPosQuietly = (planId: number) => syncFreelancerPos(planId).catch(e => { console.error("[freelancer POs]", planId, e instanceof Error ? e.message : e); return null; });

/** A freelancer's POs and the invoices they've sent against them (newest first). */
export async function myPos(crewId: number) {
  const pos = await prisma.purchaseOrder.findMany({
    where: { crewId, crewPlanId: { not: null }, status: { in: ["approved", "ordered", "delivered", "cancelled"] } }, orderBy: { createdAt: "desc" }, take: 40,
    select: { id: true, number: true, status: true, createdAt: true, entity: { select: { name: true } }, crewPlanId: true, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitCost: true } } },
  });
  const plans = await prisma.crewPlan.findMany({ where: { id: { in: pos.map(p => p.crewPlanId!) } }, select: { id: true, name: true } });
  const bills = pos.length ? await prisma.companyInvoice.findMany({ where: { purchaseOrderId: { in: pos.map(p => p.id) }, type: "purchase", status: { not: "void" } }, orderBy: { createdAt: "asc" }, select: { id: true, purchaseOrderId: true, reference: true, netAmount: true, vatAmount: true, status: true, approval: true, issueDate: true, createdAt: true } }) : [];
  return pos.map(p => {
    const total = r2(p.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
    const mine = bills.filter(b => b.purchaseOrderId === p.id);
    const invoiced = r2(mine.reduce((s, b) => s + b.netAmount, 0));
    return {
      id: p.id, number: p.number, job: plans.find(x => x.id === p.crewPlanId)?.name ?? "A job", company: p.entity?.name ?? null, cancelled: p.status === "cancelled",
      total, invoiced, left: r2(total - invoiced), lines: p.lines,
      invoices: mine.map(b => ({ id: b.id, reference: b.reference, net: b.netAmount, vat: b.vatAmount, sent: b.createdAt.toISOString(), state: b.status === "paid" ? "paid" : b.approval === "approved" ? "approved" : b.approval === "queried" ? "queried" : "sent" })),
    };
  });
}

/** A freelancer sends their invoice against one of their POs. */
export async function sendInvoice(crewId: number, userId: number, poId: number, d: { reference: string; net: number; vat: number; issueDate: string }, file: File) {
  const po = await prisma.purchaseOrder.findFirst({ where: { id: poId, crewId, crewPlanId: { not: null } }, select: { id: true, number: true, status: true, entityId: true, jobId: true, supplierId: true, crewPlanId: true, lines: { select: { quantity: true, unitCost: true } } } });
  if (!po) return { error: "That isn't one of your purchase orders", status: 404 };
  if (po.status === "cancelled") return { error: `${po.number} was cancelled: ask the office`, status: 409 };
  if (!["approved", "ordered", "delivered"].includes(po.status)) return { error: `${po.number} isn't approved yet: ask the office`, status: 409 };
  const crew = await prisma.crew.findUnique({ where: { id: crewId }, select: { name: true } });
  const supplierId = po.supplierId ?? (await supplierFor(crewId, "Freelancer: made by a freelancer invoice"));
  const dup = await prisma.companyInvoice.findFirst({ where: { type: "purchase", supplierId, reference: d.reference, status: { not: "void" } }, select: { id: true } });
  if (dup) return { error: `You've already sent invoice ${d.reference}`, status: 409 };
  const total = r2(po.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  const check = checkAgainstPo(d.net, total, (await invoicedOn([po.id])).get(po.id) ?? 0);
  const plan = po.crewPlanId ? await prisma.crewPlan.findUnique({ where: { id: po.crewPlanId }, select: { name: true } }) : null;
  const stored = await saveFile("crew-invoices", file.name, await file.arrayBuffer(), file.type);
  const owner = await ownerOfPo(po.id);
  const { bookOfEntity, supplierNominal } = await import("@/lib/nominalCodes");
  const supNominal = await supplierNominal(supplierId, await bookOfEntity(po.entityId));
  const issue = new Date(`${d.issueDate}T00:00:00Z`);
  const inv = await prisma.companyInvoice.create({
    data: {
      type: "purchase", reference: d.reference, description: `Freelancer invoice: ${crew?.name ?? "freelancer"} on ${plan?.name ?? po.number}`.slice(0, 300), party: crew?.name ?? "Freelancer",
      supplierId, entityId: po.entityId, purchaseOrderId: po.id, jobId: po.jobId, netAmount: d.net, vatAmount: d.vat, issueDate: issue, dueDate: dueFrom(issue, null), status: "received",
      notes: check.ok ? `Sent in the crew app against ${po.number} (within the PO)` : `Sent in the crew app against ${po.number}: £${check.over.toFixed(2)} MORE than is left on the PO (£${check.left.toFixed(2)})`,
      nominalCode: supNominal, approval: "waiting", ...owner, forWhat: `${po.number} · ${crew?.name ?? ""} on ${plan?.name ?? ""}`.slice(0, 200),
      fileName: file.name.slice(0, 120), fileMime: file.type, fileSize: file.size, fileKey: stored.key, fileData: stored.base64 ?? null,
    },
  });
  if (po.jobId) await prisma.jobCost.create({ data: { jobId: po.jobId, date: issue, description: `${crew?.name ?? "Freelancer"} invoice ${d.reference} (${po.number})`.slice(0, 300), supplier: crew?.name ?? null, category: "Subcontract", amount: d.net, createdById: userId } }).catch(() => null);
  await logInvoice(inv.id, "created", userId, { detail: `Sent by the freelancer in the crew app against ${po.number}` }).catch(() => null);
  await askForApproval(inv.id).catch(e => console.error("[freelancer invoice] approval", e instanceof Error ? e.message : e));
  return { invoiceId: inv.id, check };
}
