import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
import { dueFrom, resolveParty } from "@/lib/invoiceParties";
const entityOf = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { description: "The description can't be blank", party: "Who it's with can't be blank" });
  if (blank) return blank;
  const before = await prisma.companyInvoice.findUnique({ where: { id: Number(id) }, select: { status: true, type: true, party: true, issueDate: true, clientId: true, supplierId: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Who it's with, if that's being changed (6 Dec 2026)
  const type = body.type === "sales" || body.type === "purchase" ? body.type : before.type;
  const idKey = type === "sales" ? "clientId" : "supplierId";
  let who: { clientId: number | null; supplierId: number | null; party: string; termsDays: number | null } | null = null;
  if (body.party !== undefined || body[idKey] !== undefined || type !== before.type) {
    const r = await resolveParty(type, body.party ?? before.party, body[idKey] !== undefined ? body[idKey] : type === before.type ? (type === "sales" ? before.clientId : before.supplierId) : null);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    who = r;
  }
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
  const invoice = await prisma.companyInvoice.update({
    where: { id: Number(id) },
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
      status: body.status ?? undefined,
      notes: body.notes ?? undefined,
      entityId: entityOf(body.entityId),
      // When it was paid, for cash flow and money owed (5 Dec 2026)
      paidAt: body.status === undefined ? undefined : body.status === "paid" ? (before?.status === "paid" ? undefined : new Date()) : null,
    },
  });
  return NextResponse.json(invoice);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  await prisma.companyInvoice.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
