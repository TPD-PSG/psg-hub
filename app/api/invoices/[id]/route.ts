// One sales or purchase invoice. GET: everything about it (lines, payments, credit notes).
// PUT/DELETE: Finance staff can change drafts and purchase invoices; once a sales invoice or credit
// note has a number or has been sent, only admins can (6 Dec 2026).
import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
import { dueFrom, resolveParty } from "@/lib/invoiceParties";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { cleanLines } from "@/lib/salesInvoiceCore";
import { saveLines, settle } from "@/lib/salesInvoices";
const entityOf = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Finance staff for drafts and purchase invoices; admins for issued sales invoices. */
async function mayChange(inv: { type: string; number: string | null; status: string; sentAt: Date | null }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who;
  const session = await auth();
  const admin = (session?.user as { role?: string } | undefined)?.role === "admin";
  const issued = inv.type === "sales" && (!!inv.number || !!inv.sentAt || inv.status !== "draft");
  if (issued && !admin) return { error: NextResponse.json({ error: "It's been issued, so only an admin can change it. Put a mistake right with a credit note." }, { status: 403 }) };
  return who;
}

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
    },
  });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(inv);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { description: "The description can't be blank", party: "Who it's with can't be blank" });
  if (blank) return blank;
  const before = await prisma.companyInvoice.findUnique({
    where: { id: Number(id) },
    select: { id: true, status: true, type: true, kind: true, party: true, issueDate: true, clientId: true, supplierId: true, number: true, sentAt: true, netAmount: true, vatAmount: true, paidAmount: true, creditForId: true },
  });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ok = await mayChange(before);
  if ("error" in ok) return ok.error;

  // Marking it paid records a payment for what's left; it can't be un-paid while payments cover it
  if (body.status === "paid" && before.status !== "paid" && before.kind !== "credit") {
    const left = r2(before.netAmount + before.vatAmount - before.paidAmount);
    if (left > 0) await prisma.invoicePayment.create({ data: { invoiceId: before.id, amount: left, paidOn: new Date(), note: "Marked as paid", byId: ok.userId } });
  }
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
  const issueDate = body.issueDate ? toDate(body.issueDate) : body.issueDate === "" ? null : before.issueDate;
  // Due date cleared but there's an issue date: the issue date plus their terms
  let dueDate: Date | null | undefined = body.dueDate ? toDate(body.dueDate) : undefined;
  if (body.dueDate === "") {
    const cid = who ? who.clientId : before.clientId, sid = who ? who.supplierId : before.supplierId;
    const terms = who ? who.termsDays
      : cid ? (await prisma.client.findUnique({ where: { id: cid }, select: { paymentTermsDays: true } }))?.paymentTermsDays ?? null
      : sid ? (await prisma.supplier.findUnique({ where: { id: sid }, select: { paymentTermsDays: true } }))?.paymentTermsDays ?? null
      : null;
    dueDate = dueFrom(issueDate, terms);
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
      netAmount: body.netAmount !== undefined ? (money(body.netAmount) ?? 0) : undefined,
      vatAmount: body.vatAmount !== undefined ? (money(body.vatAmount) ?? 0) : undefined,
      issueDate: body.issueDate ? toDate(body.issueDate) : body.issueDate === "" ? null : undefined,
      dueDate,
      status: body.status && body.status !== "paid" ? body.status : undefined,
      notes: body.notes ?? undefined,
      entityId: entityOf(body.entityId),
    },
  });
  if (lines) await saveLines(before.id, lines);
  // Payments, credit notes and paid status worked out again
  await settle(before.id);
  if (before.creditForId) await settle(before.creditForId);
  if (before.kind === "credit" && body.status === "paid") await prisma.companyInvoice.update({ where: { id: before.id }, data: { status: "paid", paidAt: new Date() } });
  return NextResponse.json(await prisma.companyInvoice.findUnique({ where: { id: before.id } }));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const before = await prisma.companyInvoice.findUnique({ where: { id: Number(id) }, select: { id: true, type: true, number: true, status: true, sentAt: true, creditForId: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ok = await mayChange(before);
  if ("error" in ok) return ok.error;
  await prisma.companyInvoice.delete({ where: { id: before.id } });
  if (before.creditForId) await settle(before.creditForId);
  return NextResponse.json({ ok: true });
}
