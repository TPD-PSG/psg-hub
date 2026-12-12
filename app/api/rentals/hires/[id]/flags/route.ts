// Flag something on a hire to Finance (3 Dec 2026): the hire ready to invoice, a booked person ready
// to pay, or a sub-hire cost ready to pay. Flagging again brings an open flag up to date; an open
// flag can be withdrawn. Finance ticks it off in Finance → Rentals & Crew.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { draftFlag, raiseFlag } from "@/lib/financeFlags";
import { dropFlagDraft } from "@/lib/flagInvoices";

async function access(raw: string) {
  const h = await prisma.rentalHire.findUnique({ where: { id: parseInt(raw) }, select: { id: true, entityId: true } });
  if (!h) return { error: notFound() };
  const a = await staffForEntity(h.entityId);
  return "error" in a ? { error: a.error } : { hire: h, userId: a.user.userId };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await access((await params).id);
  if ("error" in a) return a.error;
  const d = await draftFlag(a.hire.id, await req.json().catch(() => ({})));
  if ("error" in d) return bad(d.error, d.status);
  const r = await raiseFlag(d.draft, a.userId);
  if ("error" in r) return bad(r.error, r.status);
  return NextResponse.json(await prisma.financeFlag.findUnique({ where: { id: r.flag.id } }), { status: r.created ? 201 : 200 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await access((await params).id);
  if ("error" in a) return a.error;
  const flagId = Number(new URL(req.url).searchParams.get("flag"));
  const f = Number.isInteger(flagId) ? await prisma.financeFlag.findUnique({ where: { id: flagId } }) : null;
  if (!f || f.hireId !== a.hire.id) return notFound();
  // Only while it's still open: once Finance has done it, it stays on record
  const gone = await prisma.financeFlag.deleteMany({ where: { id: f.id, status: "open" } });
  if (!gone.count) return bad("Finance has already dealt with this, so it can't be withdrawn", 409);
  await dropFlagDraft(f.salesInvoiceId);
  return NextResponse.json({ deleted: true });
}
