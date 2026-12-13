// One sales or purchase invoice. GET: everything about it (lines, payments, credit notes).
// PUT/DELETE: Finance staff who aren't view only (issued sales invoices too, since 6 Dec 2026). Only drafts delete; anything else
// is voided (POST ./void), and a void invoice can't be changed. Every change goes in its history.
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { bodyInGbp, currencyOf, type Currency } from "@/lib/currencyCore";
import { bookOfEntity, checkInvoiceCodes } from "@/lib/nominalCodes";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
import { dueFrom, resolveParty } from "@/lib/invoiceParties";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { cleanLines } from "@/lib/salesInvoiceCore";
import { saveLines, settle } from "@/lib/salesInvoices";
import { isDraft, mayChangeInvoice as mayChange } from "@/lib/invoiceVoid";
import { diffInvoice, invoiceHistory, logInvoice } from "@/lib/invoiceHistory";
import { invoiceSageRows, recordSageChange } from "@/lib/sageExport";
import { closedBlock } from "@/lib/financeLock";
import { canPayAlone } from "@/lib/approvalLimits";
import { askForApproval } from "@/lib/purchaseApproval";
import { askToApproveRun, unapproveRuns } from "@/lib/paymentRuns";
const entityOf = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await prisma.companyInvoice.findUnique({
    where: { id: Number((await params).id) },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      payments: { orderBy: { paidOn: "asc" }, include: { by: { select: { name: true } } } },
      creditNotes: { select: { id: true, number: true, status: true, netAmount: true, vatAmount: true, issueDate: true }, orderBy: { id: "asc" } },
      creditFor: { select: { id: true, number: true, reference: true } },
      client: { select: { id: true, name: true, billingEmail: true, paymentTermsDays: true } },
      supplier: { select: { id: true, name: true, email: true, paymentTermsDays: true } },
      entity: { select: { id: true, name: true, shortName: true } },
      approver: { select: { name: true } }, approvedBy: { select: { name: true } },
      emailedInvoice: { select: { id: true, name: true } },
      voidedBy: { select: { name: true } },
      sageExport: { select: { id: true, createdAt: true } },
    },
    omit: { fileData: true, fileKey: true },
  });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...inv, history: await invoiceHistory(inv.id) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const raw = await req.json().catch(() => ({}));
  const blank = blanked(raw, { description: "The description can't be blank", party: "Who it's with can't be blank" });
  if (blank) return blank;
  const before = await prisma.companyInvoice.findUnique({ where: { id: Number(id) }, omit: { fileData: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Another currency (13 Dec 2026): prices typed in it are turned into pounds; amounts stay in pounds
  const cur = raw.currency !== undefined || raw.exchangeRate !== undefined ? currencyOf({ currency: raw.currency ?? before.currency, exchangeRate: raw.exchangeRate ?? before.exchangeRate }) : { currency: before.currency as Currency, exchangeRate: before.exchangeRate };
  if ("error" in cur) return NextResponse.json({ error: cur.error }, { status: 400 });
  const body = bodyInGbp(raw, cur);
  const ok = await mayChange();
  if ("error" in ok) return ok.error;
  if (before.status === "void") return NextResponse.json({ error: "It's void, so it can't be changed" }, { status: 409 });
  if (body.status === "void") return NextResponse.json({ error: "Use Void, which asks why" }, { status: 400 });
  const linesBefore = body.lines === undefined ? null : await prisma.companyInvoiceLine.findMany({ where: { invoiceId: before.id }, orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitPrice: true, vatRate: true, nominalCode: true } });

  // It can't be un-paid while payments cover it. (Marking it paid records a payment, below, once every check has passed.)
  if (body.status && body.status !== "paid" && before.status === "paid" && before.kind !== "credit" && before.paidAmount > 0) {
    const pays = await prisma.invoicePayment.count({ where: { invoiceId: before.id } });
    if (pays) return NextResponse.json({ error: "Payments cover it: remove a payment to show it as not paid" }, { status: 409 });
  }

  // Who it's with, if that's being changed (6 Dec 2026)
  const type = body.type === "sales" || body.type === "purchase" ? body.type : before.type;
  const idKey = type === "sales" ? "clientId" : "supplierId";
  let who: { clientId: number | null; supplierId: number | null; party: string; termsDays: number | null } | null = null;
  if (body.party !== undefined || body[idKey] !== undefined || type !== before.type) {
    const r = await resolveParty(type, body.party ?? before.party, body[idKey] !== undefined ? body[idKey] : type === before.type ? (type === "sales" ? before.clientId : before.supplierId) : null);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    who = r;
  }
  const lines = body.lines === undefined ? null : cleanLines(body.lines);
  if (lines && "error" in lines) return NextResponse.json({ error: lines.error }, { status: 400 });
  // Sage nominal codes (7 Dec 2026): codes it has already may stay even if hidden since
  const had = [before.nominalCode, ...(await prisma.companyInvoiceLine.findMany({ where: { invoiceId: before.id }, select: { nominalCode: true } })).map(l => l.nominalCode)];
  // TWS is its own Sage company (13 Dec 2026): codes come from the invoice's company's list
  const book = await bookOfEntity(body.entityId !== undefined ? entityOf(body.entityId) ?? null : before.entityId);
  const codes = await checkInvoiceCodes(body, lines, had, book);
  if ("error" in codes) return NextResponse.json({ error: codes.error }, { status: 400 });
  // In Sage already: its codes are fixed there
  if (before.sageExportId && ((codes.code !== undefined && codes.code !== before.nominalCode) || (lines && JSON.stringify(lines.map(l => l.nominalCode ?? null)) !== JSON.stringify(had.slice(1)))))
    return NextResponse.json({ error: "It's gone to Sage, so its nominal codes can't change here" }, { status: 409 });
  const issueDate = body.issueDate ? toDate(body.issueDate) : body.issueDate === "" ? null : before.issueDate;

  // Its money, date or who it's with changing (13 Dec 2026): once it's been emailed or is in Sage that
  // needs a reason; in the closed period only an admin can; Sage gets a correction; the client a resend.
  const day = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const lineKey = (ls: { description: string; quantity: number; unitPrice: number; vatRate: number; nominalCode?: string | null }[]) => JSON.stringify(ls.map(l => [l.description, l.quantity, l.unitPrice, l.vatRate, l.nominalCode ?? null]));
  const significant = (type !== before.type)
    || (body.netAmount !== undefined && r2(money(body.netAmount) ?? 0) !== r2(before.netAmount))
    || (body.vatAmount !== undefined && r2(money(body.vatAmount) ?? 0) !== r2(before.vatAmount))
    || (body.issueDate !== undefined && day(issueDate) !== day(before.issueDate))
    || (!!who && (who.clientId !== before.clientId || who.supplierId !== before.supplierId || who.party !== before.party))
    || (codes.code !== undefined && codes.code !== before.nominalCode)
    || (before.type === "purchase" && body.reference !== undefined && (body.reference || null) !== (before.reference || null))
    || (!!lines && !!linesBefore && lineKey(lines) !== lineKey(linesBefore))
    || cur.currency !== before.currency || (cur.exchangeRate ?? null) !== (before.exchangeRate ?? null);
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  let closed = false;
  if (significant) {
    const lock = await closedBlock([before.issueDate ?? before.createdAt, issueDate], ok.admin);
    if (lock.error) return lock.error;
    closed = lock.closed;
    const gone = [before.sentAt ? "emailed to the client" : null, before.sageExportId ? "sent to Sage" : null].filter(Boolean);
    if ((gone.length || closed) && !isDraft(before) && !reason)
      return NextResponse.json({ needsReason: true, error: `${before.number ?? before.reference ?? "This invoice"} has ${gone.length ? `been ${gone.join(" and ")}` : "a date in the closed books"}. Why are you changing it?${before.sageExportId ? " Sage gets the difference in the next export." : ""}${before.sentAt ? " Send it again afterwards so the client has the new one." : ""}` }, { status: 409 });
  }
  const sageBefore = significant && before.sageExportId ? await invoiceSageRows(before.id) : null;
  // Due date cleared but there's an issue date: the issue date plus their terms
  let dueDate: Date | null | undefined = body.dueDate ? toDate(body.dueDate) : undefined;
  if (body.dueDate === "") {
    const cid = who ? who.clientId : before.clientId, sid = who ? who.supplierId : before.supplierId;
    const terms = who ? who.termsDays
      : cid ? (await prisma.client.findUnique({ where: { id: cid }, select: { paymentTermsDays: true } }))?.paymentTermsDays ?? null
      : sid ? (await prisma.supplier.findUnique({ where: { id: sid }, select: { paymentTermsDays: true } }))?.paymentTermsDays ?? null
      : null;
    dueDate = dueFrom(issueDate, terms, type);
  }
  // Marking it paid records a payment for what's left: last, so a refused save never leaves one behind,
  // and only once however often it's sent (round 5 audit, 13 Dec 2026)
  if (body.status === "paid" && before.status !== "paid" && before.kind !== "credit") {
    const left = r2(before.netAmount + before.vatAmount - before.paidAmount);
    if (left > 0 && !(await recordPayment(before.id, before.paidAmount, { amount: left, paidOn: new Date(), note: "Marked as paid", byId: ok.userId })))
      return NextResponse.json({ error: CHANGED }, { status: 409 });
  }
  await prisma.companyInvoice.update({
    where: { id: before.id },
    data: {
      type: body.type ?? undefined,
      reference: body.reference ?? undefined,
      description: body.description ?? undefined,
      party: who ? who.party || before.party : undefined,
      clientId: who ? who.clientId : undefined,
      supplierId: who ? who.supplierId : undefined,
      production: body.production ?? undefined,
      nominalCode: codes.code,
      netAmount: body.netAmount !== undefined ? (money(body.netAmount) ?? 0) : undefined,
      vatAmount: body.vatAmount !== undefined ? (money(body.vatAmount) ?? 0) : undefined,
      issueDate: body.issueDate ? toDate(body.issueDate) : body.issueDate === "" ? null : undefined,
      dueDate,
      status: body.status && body.status !== "paid" ? body.status : undefined,
      notes: body.notes ?? undefined,
      entityId: entityOf(body.entityId),
      currency: cur.currency, exchangeRate: cur.exchangeRate,
      ...(significant && before.sentAt && type === "sales" ? { changedSinceSentAt: new Date() } : {}),
    },
  });
  if (lines) await saveLines(before.id, lines);
  // Payments, credit notes and paid status worked out again
  await settle(before.id);
  if (before.creditForId) await settle(before.creditForId);
  if (before.kind === "credit" && body.status === "paid") await prisma.companyInvoice.update({ where: { id: before.id }, data: { status: "paid", paidAt: new Date() } });
  const after = await prisma.companyInvoice.findUnique({ where: { id: before.id }, omit: { fileData: true, fileKey: true } });
  if (after) {
    const changes = diffInvoice(before, after);
    const count = (n: number) => (n ? `${n} line${n === 1 ? "" : "s"}` : null);
    const same = (a: object[], b: object[]) => JSON.stringify(a.map(l => Object.values(l))) === JSON.stringify(b.map(l => Object.values(l)));
    if (lines && linesBefore && !same(linesBefore, lines.map(l => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, vatRate: l.vatRate }))))
      changes.push({ field: "Lines", from: count(linesBefore.length), to: count(lines.length) === count(linesBefore.length) ? `${count(lines.length)} (changed)` : count(lines.length) });
    if (changes.length) await logInvoice(before.id, "edited", ok.userId, { changes, detail: reason ? `Why: ${reason}${closed ? " (in the closed books)" : ""}` : null });
  }
  if (sageBefore) await recordSageChange(before.id, sageBefore, ok.userId, reason || null);
  // An approved supplier invoice whose amount or supplier changes (13 Dec 2026): approved again by someone,
  // unless whoever changed it can pay alone; a draft payment run it's on needs approving again too
  if (after && before.type === "purchase" && before.approval === "approved"
    && (r2(after.netAmount + after.vatAmount) !== r2(before.netAmount + before.vatAmount) || after.supplierId !== before.supplierId || after.party !== before.party)
    && !(await canPayAlone({ id: ok.userId, role: ok.admin ? "admin" : "member" }))) {
    await prisma.companyInvoice.update({ where: { id: before.id }, data: { approval: "waiting", approvedById: null, approvedAt: null, okById: null, okAt: null, typedById: ok.userId, approvalAskedAt: new Date() } });
    await logInvoice(before.id, "approval", ok.userId, { detail: "Its amount or supplier changed, so it needs approving again" });
    await askForApproval(before.id).catch(() => {});
    const runs = await prisma.paymentRun.findMany({ where: { status: "draft", approvedAt: { not: null }, items: { some: { invoiceId: before.id } } }, select: { id: true } });
    await unapproveRuns({ invoiceId: before.id });
    for (const r of runs) await askToApproveRun(r.id, [ok.userId]).catch(() => {});
    return NextResponse.json(await prisma.companyInvoice.findUnique({ where: { id: before.id }, omit: { fileData: true, fileKey: true } }));
  }
  return NextResponse.json(after);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const before = await prisma.companyInvoice.findUnique({ where: { id: Number(id) }, select: { id: true, type: true, number: true, status: true, sentAt: true, creditForId: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ok = await mayChange();
  if ("error" in ok) return ok.error;
  // Only drafts go; anything numbered, sent or from a supplier is kept and voided
  if (!isDraft(before)) return NextResponse.json({ error: before.status === "void" ? "It's void: void invoices are kept for the record" : "Once it's numbered, sent or a supplier's invoice it's kept: void it instead" }, { status: 409 });
  await prisma.companyInvoice.delete({ where: { id: before.id } });
  if (before.creditForId) await settle(before.creditForId);
  return NextResponse.json({ ok: true });
}
