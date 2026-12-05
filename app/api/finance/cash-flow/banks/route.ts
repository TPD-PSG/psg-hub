// Cash flow (6 Dec 2026): Finance says which companies use another company's bank account, e.g.
// Rental/Crew and PSG Apps use Production Solutions Group's. PATCH { entityId, bankWithId | null }.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";

export async function PATCH(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const entityId = Number(b.entityId);
  const bankWithId = b.bankWithId == null || b.bankWithId === "" ? null : Number(b.bankWithId);
  const entity = Number.isInteger(entityId) ? await prisma.entity.findUnique({ where: { id: entityId }, select: { id: true, _count: { select: { bankSharers: true } } } }) : null;
  if (!entity) return NextResponse.json({ error: "Choose the company" }, { status: 400 });
  if (bankWithId != null) {
    if (!Number.isInteger(bankWithId) || bankWithId === entityId) return NextResponse.json({ error: "Choose another company's bank account" }, { status: 400 });
    const holder = await prisma.entity.findUnique({ where: { id: bankWithId }, select: { bankWithId: true, archived: true } });
    if (!holder || holder.archived) return NextResponse.json({ error: "Choose another company's bank account" }, { status: 400 });
    if (holder.bankWithId) return NextResponse.json({ error: "That company uses another's bank account itself. Choose the one that holds it." }, { status: 400 });
    if (entity._count.bankSharers) return NextResponse.json({ error: "Other companies use this one's bank account. Move them first." }, { status: 409 });
  }
  await prisma.entity.update({ where: { id: entityId }, data: { bankWithId } });
  return NextResponse.json({ ok: true });
}
