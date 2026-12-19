// A production's PM fee, its payment stages and its weekly retainer. GET: PSG staff with the production's
// budget, or Finance. PUT: Finance only (12 Dec 2026, Toby: "Finance does it all"); stages already invoiced
// stay as they are (change them on the invoice), the rest are replaced by the list sent. A stage can be
// payable on a production milestone: its date then follows the production's key dates.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { inScope } from "@/lib/companyScope";
import { parseStages } from "@/lib/feeStages";
import { MILESTONES, milestoneDate, milestoneLabel, stageDue } from "@/lib/pmBillingCore";
import { toDate } from "@/lib/parse";
import { contractReadOn } from "@/lib/pmContractRead"; // a bad date counts as blank, not a server error (audit round 2)

const live = (i: { status: string; voidedAt: Date | null } | null) => !!i && i.status !== "void" && !i.voidedAt;

async function read(productionId: number, canEdit: boolean) {
  const p = await prisma.production.findUnique({
    where: { id: productionId },
    select: {
      pmFee: true, retainerWeekly: true, pmContractName: true, pmContractAt: true,
      feeStages: { where: { kind: "pm" }, orderBy: { sortOrder: "asc" }, include: { invoice: { select: { id: true, number: true, status: true, voidedAt: true, sentAt: true, paidAt: true } } } },
      fromOpportunity: { select: { id: true, title: true } },
      keyDates: { select: { type: true, startDate: true } },
    },
  });
  if (!p) return null;
  return {
    pmFee: p.pmFee, retainerWeekly: p.retainerWeekly, deal: p.fromOpportunity, canEdit,
    contract: p.pmContractName ? { name: p.pmContractName, at: p.pmContractAt } : null, readOn: contractReadOn(),
    stages: p.feeStages.map(({ invoice, ...s }) => ({ ...s, milestoneLabel: milestoneLabel(s.milestone), invoice: live(invoice) ? invoice : null })),
    // The production's date for each milestone, for the editor
    milestones: MILESTONES.map(m => ({ ...m, date: milestoneDate(p.keyDates, m.key) })),
  };
}

/** Finance (with the company), or nobody: who can change it. */
async function financeFor(productionId: number) {
  const fin = await requireFinanceStaff();
  if ("error" in fin) return null;
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true } });
  return p && inScope(fin.limit, p.entityId) ? fin : null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const productionId = Number((await params).id);
  const fin = await financeFor(productionId);
  if (!fin) {
    const access = await requireProductionAccess(productionId, "budget");
    if ("error" in access) return access.error;
    if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  }
  const fee = await read(productionId, !!fin && !fin.viewOnly);
  return fee ? NextResponse.json(fee) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const productionId = Number((await params).id);
  const who = await requireFinanceEditor();
  if ("error" in who) return NextResponse.json({ error: "Only Finance set up PM fees and retainers" }, { status: 403 });
  const prod = await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true, keyDates: { select: { type: true, startDate: true } }, feeStages: { where: { kind: "pm" }, include: { invoice: { select: { number: true, status: true, voidedAt: true } } } } } });
  if (!prod || !inScope(who.limit, prod.entityId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
  const pmFee = num(body.pmFee), retainerWeekly = num(body.retainerWeekly);
  if (pmFee != null && (!Number.isFinite(pmFee) || pmFee < 0)) return NextResponse.json({ error: "PM fee must be an amount" }, { status: 400 });
  if (retainerWeekly != null && (!Number.isFinite(retainerWeekly) || retainerWeekly < 0)) return NextResponse.json({ error: "The weekly retainer must be an amount" }, { status: 400 });
  const parsed = parseStages(body.stages ?? []);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  // Stages already invoiced stay exactly as they are
  const invoiced = prod.feeStages.filter(s => live(s.invoice));
  for (const s of invoiced) {
    const sent = parsed.stages.find(x => x.id === s.id);
    const ref = s.invoice?.number ? `invoice ${s.invoice.number}` : "a draft invoice";
    if (!sent) return NextResponse.json({ error: `"${s.label}" is on ${ref}: void or delete that first` }, { status: 400 });
    if (Math.abs(sent.amount - s.amount) > 0.005) return NextResponse.json({ error: `"${s.label}" is on ${ref}: change the amount on the invoice` }, { status: 400 });
  }
  // A milestone with no date yet needs a date typed (12 Dec 2026, Toby)
  for (const s of parsed.stages) {
    if (invoiced.some(x => x.id === s.id)) continue;
    if (!stageDue(s, prod.keyDates)) {
      const m = milestoneLabel(s.milestone);
      return NextResponse.json({ error: m ? `"${s.label}": the production has no ${m.toLowerCase()} date yet, so type a date for it` : `"${s.label}" needs a date or a milestone` }, { status: 400 });
    }
  }
  const day = (v: string | null) => toDate(v) ?? null;
  const own = new Set(prod.feeStages.map(s => s.id));
  const keepIds = parsed.stages.map(s => s.id).filter((id): id is number => !!id && own.has(id));
  await prisma.$transaction(async tx => {
    await tx.production.update({ where: { id: productionId }, data: { pmFee, retainerWeekly: retainerWeekly || null } });
    await tx.feeStage.deleteMany({ where: { productionId, kind: "pm", id: { notIn: keepIds } } }); // event management payments are the event's (stage 1.3)
    for (const [i, s] of parsed.stages.entries()) {
      const due = stageDue(s, prod.keyDates);
      if (s.id && own.has(s.id) && invoiced.some(x => x.id === s.id)) { await tx.feeStage.update({ where: { id: s.id }, data: { sortOrder: i, label: s.label } }); continue; }
      const data = { label: s.label, amount: s.amount, milestone: s.milestone ?? null, offsetDays: s.offsetDays ?? 0, dueDate: due ? new Date(`${due}T12:00:00Z`) : null, invoicedAt: day(s.invoicedAt), paidAt: day(s.paidAt), sortOrder: i };
      if (s.id && own.has(s.id)) await tx.feeStage.update({ where: { id: s.id }, data });
      else await tx.feeStage.create({ data: { ...data, productionId } });
    }
  });
  return NextResponse.json(await read(productionId, true));
}
