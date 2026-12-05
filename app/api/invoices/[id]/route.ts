import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
const entityOf = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { description: "The description can't be blank", party: "Who it's with can't be blank" });
  if (blank) return blank;
  const before = await prisma.companyInvoice.findUnique({ where: { id: Number(id) }, select: { status: true } });
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const invoice = await prisma.companyInvoice.update({
    where: { id: Number(id) },
    data: {
      type: body.type ?? undefined,
      reference: body.reference ?? undefined,
      description: body.description ?? undefined,
      party: body.party ?? undefined,
      production: body.production ?? undefined,
      netAmount: body.netAmount !== undefined ? (money(body.netAmount) ?? 0) : undefined,
      vatAmount: body.vatAmount !== undefined ? (money(body.vatAmount) ?? 0) : undefined,
      issueDate: body.issueDate ? toDate(body.issueDate) : body.issueDate === "" ? null : undefined,
      dueDate: body.dueDate ? toDate(body.dueDate) : body.dueDate === "" ? null : undefined,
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
