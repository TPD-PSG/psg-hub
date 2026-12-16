// Emailed invoices: file a checked invoice. Finance only. One of:
//   overhead: onto Finance's Purchase invoices list (the company's own costs)
//   po:       against a workshop purchase order; if the PO is for a job, its net goes on the job's costs
//   job:      straight onto a job's costs (no PO)
//   budget:   it's already been filed on a show budget's spend item (the matcher did that); record where
//   split:    across several of overheads, jobs, POs and show budget lines (16 Dec 2026): parts [{ kind, net,
//             jobId | purchaseOrderId | lineId, category }] adding up to the net; Finance approves paying it
//   freelancer: against one of their bookings: a rentals hire ticks off their crew pay in Rentals & Crew;
//             a show booking has already been filed on that show's budget by the matcher (expenseId)
// Whichever it is, it also goes on Purchase invoices as something to pay, waiting for its budget owner
// to approve it (lib/purchaseApproval; 6 Dec 2026).
// An invoice number already filed from the same supplier comes back as a 409 unless confirmDuplicate.
// Supplier (10 Dec 2026): supplierId picks a register supplier; newSupplier adds one from the invoice's
// details (lib/supplierFromInvoice); otherwise the same name, email or company domain finds them.
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff, INVOICE_SELECT, invoiceOut, crewBookings } from "@/lib/emailedInvoices";
import { COST_CATEGORIES } from "@/lib/jobCosting";
import { isFileAs, netOf } from "@/lib/invoiceInbox";
import { sameSupplier } from "@/lib/invoiceMatchCore";
import { fmtMoney } from "@/lib/format";
import { dueFrom, resolveParty } from "@/lib/invoiceParties";
import { checkProposal, matchSupplier } from "@/lib/supplierFromInvoice";
import { saveBank } from "@/lib/supplierBank";
import { bookOfEntity, checkNominal, supplierNominal } from "@/lib/nominalCodes";
import { askForApproval, ownerOfJob, ownerOfPo, ownerOfShow, type Owner } from "@/lib/purchaseApproval";
import type { Prisma } from "@prisma/client";
import { pushInvoiceExpenses, type ExpenseTarget } from "@/lib/invoiceExpenses";
import { loadFile, saveFile } from "@/lib/storage";
import { phaseFor } from "@/lib/invoiceMatchCore";
import { afterBudgetChange } from "@/lib/budgetAlerts";

type Ctx = { params: Promise<{ id: string }> };
const r2 = (n: number) => Math.round(n * 100) / 100;
const intOf = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const inv = Number.isInteger(id) ? await prisma.emailedInvoice.findUnique({ where: { id } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status !== "waiting") return NextResponse.json({ error: "It's already been dealt with" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (!isFileAs(b.as)) return NextResponse.json({ error: "Choose where it goes" }, { status: 400 });
  const as = b.as;
  const net = netOf(inv);
  if (net == null) return NextResponse.json({ error: "Fill in the invoice total first" }, { status: 400 });
  const gross = inv.gross ?? r2(net + (inv.vat ?? 0));
  const vat = inv.vat ?? r2(gross - net);
  if (!inv.supplier?.trim()) return NextResponse.json({ error: "Fill in who it's from first" }, { status: 400 });
  // Which of our companies it's for (10 Dec 2026): always chosen by a person, never guessed
  const entityId = intOf(b.entityId);
  const entity = entityId ? await prisma.entity.findUnique({ where: { id: entityId }, select: { id: true, name: true, archived: true } }) : null;
  if (!entity || entity.archived) return NextResponse.json({ error: "Choose which company it's for" }, { status: 400 });

  // The same invoice from the same supplier already filed (budget filing checks its own)
  if (as !== "budget" && inv.invoiceNumber && b.confirmDuplicate !== true) {
    const same = await prisma.emailedInvoice.findMany({ where: { status: "filed", id: { not: inv.id } }, select: { invoiceNumber: true, supplier: true, filedNote: true } });
    const dup = same.find(x => x.invoiceNumber?.trim().toLowerCase() === inv.invoiceNumber!.trim().toLowerCase() && sameSupplier(x.supplier, inv.supplier));
    if (dup) return NextResponse.json({ duplicate: true, error: `Invoice ${inv.invoiceNumber} from ${inv.supplier} has already been filed (${dup.filedNote ?? "elsewhere"}). File it again anyway?` }, { status: 409 });
  }

  const what = `${inv.supplier} invoice${inv.invoiceNumber ? ` ${inv.invoiceNumber}` : ""}`;
  const done = { status: "filed", filedAs: as, doneById: who.userId, doneAt: new Date() };
  const claim = { id: inv.id, status: "waiting" }; // only if no one else filed it meanwhile
  const category = typeof b.category === "string" && COST_CATEGORIES.includes(b.category) ? b.category : "Materials";
  const costLine = (jobId: number, poNumber?: string) => ({
    jobId, date: inv.issueDate ?? inv.receivedAt, description: `${what}${poNumber ? ` (${poNumber})` : ""}`.slice(0, 300),
    supplier: inv.supplier, category, amount: net, createdById: who.userId,
  });

  // The purchase invoice to pay, linked to the supplier record (10 Dec 2026): the one picked on the
  // Emailed in screen (or found for it there), a new one added from the invoice's details, or else the
  // register supplier with the same name. A new supplier is added only once the rest has checked out.
  let newSup: Extract<ReturnType<typeof checkProposal>, { supplier: unknown }> | null = null;
  if (b.newSupplier && as !== "freelancer") {
    const c = checkProposal(b.newSupplier);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    newSup = c;
  }
  const party = newSup ? { clientId: null, supplierId: null, party: inv.supplier, termsDays: newSup.supplier.termsDays } : await resolveParty("purchase", inv.supplier, b.supplierId ?? undefined);
  if ("error" in party) return NextResponse.json({ error: party.error }, { status: 400 });
  let sup: { supplierId: number | null; termsDays: number | null } | null = party;
  if (!newSup && !sup.supplierId && !b.supplierId) {
    // Not the same name: the same email or company domain still finds them
    const m = matchSupplier(inv, await prisma.supplier.findMany({ select: { id: true, name: true, email: true, website: true, paymentTermsDays: true } }));
    if (m) sup = { supplierId: m.supplier.id, termsDays: m.supplier.paymentTermsDays };
  }
  // Sage nominal code: the one picked, else the supplier's default (else Sage's purchase default at export)
  // TWS is its own Sage company (13 Dec 2026): the code and supplier default come from the company's list
  const book = await bookOfEntity(entity?.id);
  const nc = await checkNominal(b.nominalCode === "" ? null : b.nominalCode, undefined, book);
  if ("error" in nc) return NextResponse.json({ error: nc.error }, { status: 400 });
  const supNominal = await supplierNominal(sup?.supplierId, book);
  const nominalCode = nc.code ?? supNominal;
  const nobody: Owner = { approverId: null, approveProductionId: null };
  type Links = Owner & { forWhat: string; purchaseOrderId?: number | null; jobId?: number | null; productionId?: number | null; expenseId?: number | null };
  // A new supplier is added in the same step as the invoice, so a refusal or a clash adds nobody
  const bill = async (tx: Prisma.TransactionClient, l: Links) => {
    if (newSup && !sup?.supplierId) {
      const { termsDays, ...rest } = newSup.supplier;
      const made = await tx.supplier.create({ data: { ...rest, paymentTermsDays: termsDays, notes: [rest.notes, `Added from their invoice${inv.invoiceNumber ? ` ${inv.invoiceNumber}` : ""} (emailed in)`].filter(Boolean).join(" · ") } });
      sup = { supplierId: made.id, termsDays };
    }
    return (await tx.companyInvoice.create({
    data: {
      type: "purchase", reference: inv.invoiceNumber, description: (inv.summary ?? `Invoice from ${inv.supplier}`).slice(0, 300), party: inv.supplier!,
      netAmount: net, vatAmount: vat, issueDate: inv.issueDate, dueDate: inv.dueDate ?? dueFrom(inv.issueDate, sup?.termsDays), status: "received", notes: "From an emailed invoice",
      supplierId: sup?.supplierId ?? null, entityId: entity.id, nominalCode, approval: "waiting", ...l, forWhat: l.forWhat.slice(0, 200),
    },
    select: { id: true },
  })).id;
  };
  let billId: number | null = null;
  let budgetsTouched: number[] = [];
  // A freelancer's invoice: where its expense lines go once it's filed (11 Dec 2026)
  let expensesTo: ExpenseTarget | null = null;

  try {
    if (as === "overhead") {
      await prisma.$transaction(async tx => {
        const ci = { id: billId = await bill(tx, { ...nobody, forWhat: "Company overheads" }) };
        const n = await tx.emailedInvoice.updateMany({ where: claim, data: { ...done, companyInvoiceId: ci.id, filedNote: `Purchase invoices · ${fmtMoney(gross)}` } });
        if (n.count !== 1) throw new Error("taken");
      });
    } else if (as === "po") {
      const poId = intOf(b.purchaseOrderId);
      const po = poId ? await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { id: true, number: true, status: true, jobId: true, job: { select: { number: true } }, crewId: true, crewPlanId: true } }) : null;
      if (!po) return NextResponse.json({ error: "Pick the purchase order it's for" }, { status: 400 });
      if (po.status === "cancelled") return NextResponse.json({ error: `${po.number} was cancelled: pick another PO or a job` }, { status: 400 });
      const owner = await ownerOfPo(po.id);
      await prisma.$transaction(async tx => {
        const cost = po.jobId ? await tx.jobCost.create({ data: costLine(po.jobId, po.number) }) : null;
        billId = await bill(tx, { ...owner, forWhat: `${po.number}${po.job ? ` · job ${po.job.number}` : ""}`, purchaseOrderId: po.id, jobId: po.jobId });
        const n = await tx.emailedInvoice.updateMany({
          where: claim,
          data: { ...done, purchaseOrderId: po.id, jobCostId: cost?.id ?? null, companyInvoiceId: billId, poNumber: inv.poNumber ?? po.number, filedNote: `${po.number}${po.job ? ` · job ${po.job.number} costs` : ""} · ${fmtMoney(net)} net` },
        });
        if (n.count !== 1) throw new Error("taken");
      });
      // A freelancer's own PO for a crew booking: the labour is on the PO, their expenses go to Crew expenses
      if (po.crewId && po.crewPlanId) {
        const plan = await prisma.crewPlan.findUnique({ where: { id: po.crewPlanId }, select: { productionId: true, hireId: true, picks: { where: { crewId: po.crewId }, select: { id: true }, take: 1 } } });
        expensesTo = { crewId: po.crewId, pickId: plan?.picks[0]?.id ?? null, productionId: plan?.productionId ?? null, hireId: plan?.hireId ?? null };
      }
    } else if (as === "job") {
      const jobId = intOf(b.jobId);
      const job = jobId ? await prisma.job.findUnique({ where: { id: jobId }, select: { id: true, number: true } }) : null;
      if (!job) return NextResponse.json({ error: "Pick the job it's for" }, { status: 400 });
      const owner = await ownerOfJob(job.id);
      await prisma.$transaction(async tx => {
        const cost = await tx.jobCost.create({ data: costLine(job.id) });
        billId = await bill(tx, { ...owner, forWhat: `Job ${job.number}`, jobId: job.id });
        const n = await tx.emailedInvoice.updateMany({ where: claim, data: { ...done, jobCostId: cost.id, companyInvoiceId: billId, filedNote: `Job ${job.number} costs · ${fmtMoney(net)} net` } });
        if (n.count !== 1) throw new Error("taken");
      });
    } else if (as === "split") {
      const parts = await readSplit(b.parts, net, vat, category);
      if ("error" in parts) return NextResponse.json({ error: parts.error }, { status: 400 });
      // each show budget part gets its own copy of the invoice, as the matcher files one
      const budgetParts = parts.filter(x => x.kind === "budget");
      const buf = budgetParts.length ? await loadFile(inv.fileKey, inv.file) : null;
      const copies = buf ? await Promise.all(budgetParts.map(() => saveFile("spend-documents", inv.name, buf, inv.mime))) : [];
      const said = parts.map(x => `${x.label} ${fmtMoney(x.net)}`).join(" · ");
      await prisma.$transaction(async tx => {
        billId = await bill(tx, { ...nobody, forWhat: `Split: ${said}` });
        let copy = 0;
        for (const x of parts) {
          let jobCostId: number | null = null, expenseId: number | null = null;
          if (x.jobId) jobCostId = (await tx.jobCost.create({ data: { ...costLine(x.jobId, x.poNumber ?? undefined), amount: x.net, category: x.category } })).id;
          if (x.kind === "budget" && x.line) {
            const gross = r2(x.net + x.vat);
            const exp = await tx.expense.create({ data: {
              budgetLineId: x.line.id, description: `${what}${inv.summary ? ` · ${inv.summary}` : ""} (part of a split invoice)`.slice(0, 300), supplier: inv.supplier, poNumber: inv.poNumber,
              phase: phaseFor(inv.issueDate?.toISOString().slice(0, 10) ?? null, x.line.start, x.line.end), spent: gross, committed: x.net,
              paymentDue: inv.dueDate,
            } });
            const c = copies[copy++];
            await tx.spendDocument.create({ data: {
              expenseId: exp.id, type: "invoice", name: inv.name, mime: inv.mime, file: c?.base64 ?? "", fileKey: c?.key ?? null,
              invoiceDate: inv.dueDate, invoiceAmount: gross, invoiceNet: x.net, invoiceNumber: inv.invoiceNumber,
            } });
            expenseId = exp.id;
          }
          await tx.emailedInvoiceSplit.create({ data: { emailedInvoiceId: inv.id, kind: x.kind, net: x.net, vat: x.vat, label: x.label, jobId: x.jobId, purchaseOrderId: x.poId, jobCostId, expenseId } });
        }
        const n = await tx.emailedInvoice.updateMany({ where: claim, data: { ...done, companyInvoiceId: billId, filedNote: `Split: ${said}`.slice(0, 300) } });
        if (n.count !== 1) throw new Error("taken");
      });
      budgetsTouched = [...new Set(budgetParts.map(x => x.line!.productionId))];
    } else if (as === "freelancer") {
      const crewId = intOf(b.crewId);
      const crew = crewId ? await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true } }) : null;
      if (!crew) return NextResponse.json({ error: "Choose the freelancer" }, { status: 400 });
      const booking = (await crewBookings(crew.id)).find(x => x.key === b.booking);
      if (!booking) return NextResponse.json({ error: "Pick the booking it's for" }, { status: 400 });
      const [kind, rawId] = booking.key.split(":");
      const link = kind === "offer" ? { crewOfferId: Number(rawId) } : { productionCrewId: Number(rawId) };
      if (booking.kind === "show") {
        const expenseId = intOf(b.expenseId);
        const exp = expenseId ? await prisma.expense.findUnique({ where: { id: expenseId }, select: { id: true, budgetLine: { select: { productionId: true, department: true, description: true } } } }) : null;
        if (!exp || exp.budgetLine.productionId !== booking.productionId) return NextResponse.json({ error: `File it on ${booking.label}'s budget first` }, { status: 400 });
        const owner = await ownerOfShow(exp.budgetLine.productionId);
        await prisma.$transaction(async tx => {
          billId = await bill(tx, { ...owner, forWhat: `${crew.name} · ${booking.label}`, productionId: exp.budgetLine.productionId, expenseId: exp.id });
          const n = await tx.emailedInvoice.updateMany({ where: claim, data: { ...done, crewId: crew.id, ...link, expenseId: exp.id, companyInvoiceId: billId, filedNote: `${crew.name} · ${booking.label} › ${exp.budgetLine.department}: ${exp.budgetLine.description}`.slice(0, 300) } });
          if (n.count !== 1) throw new Error("taken");
        });
      } else {
        // Rentals crew: whoever set up the hire approves it
        const offer = kind === "offer" ? await prisma.crewOffer.findUnique({ where: { id: Number(rawId) }, select: { job: { select: { hire: { select: { createdById: true } } } } } }) : null;
        const owner: Owner = { approverId: offer?.job.hire?.createdById ?? null, approveProductionId: null };
        await prisma.$transaction(async tx => {
          billId = await bill(tx, { ...owner, forWhat: `${crew.name} · crew pay for ${booking.label}` });
          const f = booking.flag;
          if (f?.status === "open") await tx.financeFlag.update({ where: { id: f.id }, data: { status: "done", doneAt: new Date(), doneById: who.userId, reference: inv.invoiceNumber?.slice(0, 100) ?? undefined, notes: `Their invoice came by email: ${fmtMoney(gross)}` } });
          const n = await tx.emailedInvoice.updateMany({
            where: claim,
            data: { ...done, crewId: crew.id, ...link, financeFlagId: f?.id ?? null, companyInvoiceId: billId, filedNote: `${crew.name} · crew pay for ${booking.label}${f ? (f.status === "open" ? " (ticked off in Rentals & Crew)" : " (already ticked off)") : " (not yet flagged to pay)"}`.slice(0, 300) },
          });
          if (n.count !== 1) throw new Error("taken");
        });
      }
      // Crew expenses (6 Dec 2026): their approved claims on this booking were on this invoice
      if (kind === "offer") await prisma.crewExpense.updateMany({ where: { offerId: Number(rawId), crewId: crew.id, status: "approved", crewInvoiceId: null }, data: { crewInvoiceId: inv.id } });
      if (kind === "offer") {
        const o = await prisma.crewOffer.findUnique({ where: { id: Number(rawId) }, select: { job: { select: { productionId: true, hireId: true } } } });
        expensesTo = { crewId: crew.id, offerId: Number(rawId), productionId: o?.job.productionId ?? null, hireId: o?.job.hireId ?? null };
      } else expensesTo = { crewId: crew.id, productionId: booking.productionId ?? null };
    } else {
      const expenseId = intOf(b.expenseId);
      const exp = expenseId ? await prisma.expense.findUnique({ where: { id: expenseId }, select: { id: true, description: true, budgetLine: { select: { productionId: true, department: true, description: true, production: { select: { name: true } } } } } }) : null;
      if (!exp) return NextResponse.json({ error: "File it on a show budget first" }, { status: 400 });
      const owner = await ownerOfShow(exp.budgetLine.productionId);
      await prisma.$transaction(async tx => {
        billId = await bill(tx, { ...owner, forWhat: `${exp.budgetLine.production.name} › ${exp.budgetLine.department}`, productionId: exp.budgetLine.productionId, expenseId: exp.id });
        const n = await tx.emailedInvoice.updateMany({
          where: claim,
          data: { ...done, expenseId: exp.id, companyInvoiceId: billId, filedNote: `${exp.budgetLine.production.name} › ${exp.budgetLine.department}: ${exp.budgetLine.description} › ${exp.description}`.slice(0, 300) },
        });
        if (n.count !== 1) throw new Error("taken");
      });
    }
  } catch (e) {
    if (e instanceof Error && e.message === "taken") return NextResponse.json({ error: "Someone else has just dealt with it. Reload the list." }, { status: 409 });
    throw e;
  }
  for (const pid of budgetsTouched) await afterBudgetChange(pid).catch(e => console.error("[file-it] budget", e instanceof Error ? e.message : e));
  // Their expense lines go to Crew expenses, to be checked there
  const pushed = expensesTo ? await pushInvoiceExpenses(inv.id, expensesTo, who.userId).catch(e => { console.error("[file-it] expenses", e instanceof Error ? e.message : e); return null; }) : null;
  if (pushed && (pushed.added || pushed.linked)) {
    const f0 = await prisma.emailedInvoice.findUnique({ where: { id: inv.id }, select: { filedNote: true } });
    await prisma.emailedInvoice.update({ where: { id: inv.id }, data: { filedNote: `${f0?.filedNote ?? ""} · expenses ${fmtMoney(pushed.total)} to Crew expenses`.slice(0, 300) } });
  }
  // Say which company on the filed line
  const filed = await prisma.emailedInvoice.findUnique({ where: { id: inv.id }, select: { filedNote: true } });
  if (filed?.filedNote && !filed.filedNote.includes(`for ${entity.name}`)) await prisma.emailedInvoice.update({ where: { id: inv.id }, data: { filedNote: `${filed.filedNote} · for ${entity.name}`.slice(0, 300) } });
  // The new supplier's bank details, read off this invoice and checked by Finance: logged and Finance told
  let added: { id: number; name: string } | null = null;
  if (newSup && sup?.supplierId && billId) {
    added = { id: sup.supplierId, name: newSup.supplier.name };
    if (newSup.bank) await saveBank(sup.supplierId, who.userId, newSup.bank).catch(e => console.error("[file-it] bank", e instanceof Error ? e.message : e));
  }
  // Ask its budget owner (or Finance) to approve it
  if (billId) await logInvoice(billId, "created", who.userId, { detail: `Filed from an emailed invoice (${inv.name})` });
  if (billId) await askForApproval(billId).catch(e => console.error("[file-it] approval", e instanceof Error ? e.message : e));
  const out = await prisma.emailedInvoice.findUniqueOrThrow({ where: { id: inv.id }, select: INVOICE_SELECT });
  return NextResponse.json({ invoice: invoiceOut(out), addedSupplier: added, expenses: pushed }, { status: 201 });
}

type SplitPart = {
  kind: "overhead" | "job" | "po" | "budget"; net: number; vat: number; label: string; category: string;
  jobId: number | null; poId: number | null; poNumber: string | null;
  line: { id: number; productionId: number; start: string | null; end: string | null } | null;
};
/** The parts of a split invoice, checked: each a real place with an amount, together the invoice's net. VAT is
 *  shared in proportion (the last part takes the pennies). */
async function readSplit(raw: unknown, net: number, vat: number, defaultCategory: string): Promise<SplitPart[] | { error: string }> {
  const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]).slice(0, 30) : [];
  if (list.length < 2) return { error: "Split it into two parts or more" };
  const out: SplitPart[] = [];
  for (const [i, p] of list.entries()) {
    const n = typeof p?.net === "number" ? r2(p.net) : typeof p?.net === "string" ? r2(Number(p.net.replace(/[£,\s]/g, ""))) : NaN;
    if (!Number.isFinite(n) || n === 0) return { error: `Part ${i + 1} needs an amount` };
    const category = typeof p.category === "string" && COST_CATEGORIES.includes(p.category) ? p.category : defaultCategory;
    const base = { net: n, vat: 0, category, jobId: null, poId: null, poNumber: null, line: null };
    if (p.kind === "overhead") out.push({ ...base, kind: "overhead", label: "Company overheads" });
    else if (p.kind === "job") {
      const id = intOf(p.jobId);
      const job = id ? await prisma.job.findUnique({ where: { id }, select: { id: true, number: true } }) : null;
      if (!job) return { error: `Pick the job for part ${i + 1}` };
      out.push({ ...base, kind: "job", jobId: job.id, label: `Job ${job.number} costs` });
    } else if (p.kind === "po") {
      const id = intOf(p.purchaseOrderId);
      const po = id ? await prisma.purchaseOrder.findUnique({ where: { id }, select: { id: true, number: true, status: true, jobId: true, job: { select: { number: true } } } }) : null;
      if (!po) return { error: `Pick the purchase order for part ${i + 1}` };
      if (po.status === "cancelled") return { error: `${po.number} was cancelled: pick another for part ${i + 1}` };
      out.push({ ...base, kind: "po", poId: po.id, poNumber: po.number, jobId: po.jobId, label: `${po.number}${po.job ? ` · job ${po.job.number}` : ""}` });
    } else if (p.kind === "budget") {
      const id = intOf(p.lineId);
      const line = id ? await prisma.budgetLine.findUnique({ where: { id }, select: { id: true, department: true, description: true, productionId: true, production: { select: { name: true, startDate: true, endDate: true } } } }) : null;
      if (!line) return { error: `Pick the show budget line for part ${i + 1}` };
      out.push({ ...base, kind: "budget", line: { id: line.id, productionId: line.productionId, start: line.production.startDate?.toISOString() ?? null, end: line.production.endDate?.toISOString() ?? null }, label: `${line.production.name} › ${line.department}: ${line.description}`.slice(0, 120) });
    } else return { error: `Choose where part ${i + 1} goes` };
  }
  const sum = r2(out.reduce((a, x) => a + x.net, 0));
  if (Math.abs(sum - net) > 0.005) return { error: `The parts come to ${fmtMoney(sum)}: they need to add up to the invoice's net, ${fmtMoney(net)}` };
  let left = vat;
  out.forEach((x, i) => { x.vat = i === out.length - 1 ? r2(left) : r2(vat * x.net / net); left = r2(left - x.vat); });
  return out;
}
