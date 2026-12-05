// Crew expenses from the crew member's own booking link (no login, 6 Dec 2026): once they're booked
// they can send train fares, mileage and other costs (with a receipt), and see whether each has been
// approved or queried. They can take one back until it's approved.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile, removeFile } from "@/lib/storage";
import { expenseRates } from "@/lib/crewExpenses";
import { readClaim, readReceipt, needsReceipt, claimForCrew } from "@/lib/crewExpensesCore";

const MAX_CLAIMS = 60; // on one booking

const loadBooked = (token: string) => (/^[A-Za-z0-9_-]{20,64}$/.test(token)
  ? prisma.crewOffer.findUnique({ where: { token }, select: { id: true, status: true, crewId: true, job: { select: { productionId: true, hireId: true } } } })
  : null);

const list = async (offerId: number) => {
  const rows = await prisma.crewExpense.findMany({ where: { offerId }, orderBy: [{ createdAt: "desc" }] });
  const { mileRate } = await expenseRates();
  return { claims: rows.map(claimForCrew), mileRate };
};

const gone = () => NextResponse.json({ error: "This link isn't right, or the booking has been withdrawn" }, { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await loadBooked((await params).token);
  if (!o) return gone();
  if (o.status !== "booked") return NextResponse.json({ error: "Expenses can be sent once you're booked" }, { status: 409 });
  return NextResponse.json(await list(o.id));
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await loadBooked((await params).token);
  if (!o) return gone();
  if (o.status !== "booked") return NextResponse.json({ error: "Expenses can be sent once you're booked" }, { status: 409 });
  if ((await prisma.crewExpense.count({ where: { offerId: o.id } })) >= MAX_CLAIMS) return NextResponse.json({ error: "That's a lot of expenses on one booking: call us and we'll sort it" }, { status: 409 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Nothing came through" }, { status: 400 });
  const { mileRate } = await expenseRates();
  const c = readClaim(b, mileRate);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const r = readReceipt(b.receipt);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (needsReceipt(c.data.kind) && !r.file) return NextResponse.json({ error: "Add a photo or PDF of the receipt" }, { status: 400 });
  const saved = r.file ? await saveFile("crew-expenses", r.file.name, r.file.buffer, r.file.mime) : null;
  await prisma.crewExpense.create({
    data: {
      ...c.data, crewId: o.crewId, offerId: o.id, productionId: o.job.productionId, hireId: o.job.hireId, source: "crew",
      ...(r.file && saved ? { receiptName: r.file.name, receiptMime: r.file.mime, receiptKey: saved.key, receiptData: saved.base64 } : {}),
    },
  });
  return NextResponse.json(await list(o.id), { status: 201 });
}

/** Take one back (?id=), until it's approved. */
export async function DELETE(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await loadBooked((await params).token);
  if (!o) return gone();
  const id = Number(new URL(req.url).searchParams.get("id"));
  const e = Number.isInteger(id) ? await prisma.crewExpense.findFirst({ where: { id, offerId: o.id } }) : null;
  if (!e) return NextResponse.json({ error: "That expense isn't on this booking" }, { status: 404 });
  if (e.status !== "submitted" && e.status !== "queried") return NextResponse.json({ error: "That one's already been dealt with: call us if it needs changing" }, { status: 409 });
  await prisma.crewExpense.delete({ where: { id: e.id } });
  await removeFile(e.receiptKey).catch(() => null);
  return NextResponse.json(await list(o.id));
}
