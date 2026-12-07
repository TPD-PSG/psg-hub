// Crew app (stage 3c, 7 Dec 2026): the signed-in crew login's own expenses. GET their claims and the
// booked shifts they can claim against; POST a claim on one of those shifts (train, mileage at the
// Hub's rate, or other with a receipt), and whoever runs the booking is told; DELETE ?id= takes one
// back until it's approved. The same checks as the booking-link expenses.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { myExpenses } from "@/lib/crewEarnings";
import { saveFile, removeFile } from "@/lib/storage";
import { expenseRates } from "@/lib/crewExpenses";
import { readClaim, readReceipt, needsReceipt, KIND_LABEL } from "@/lib/crewExpensesCore";
import { readPlan } from "@/lib/crewPlanCore";
import { notify } from "@/lib/clientPortal";

export const dynamic = "force-dynamic";
const MAX_CLAIMS = 60; // on one booking

const list = async (crewId: number) => ({ ...(await myExpenses(crewId)), mileRate: (await expenseRates()).mileRate });

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json(await list(u.crew.id));
}

export async function POST(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Nothing came through" }, { status: 400 });
  const pickId = Number(b.pickId);
  const k = Number.isInteger(pickId) && pickId > 0 ? await prisma.crewPlanPick.findFirst({
    where: { id: pickId, crewId: u.crew.id, status: { in: ["confirmed", "sheet_sent", "times_confirmed"] }, plan: { isTemplate: false, status: { not: "cancelled" } } },
    select: { id: true, roleId: true, plan: { select: { id: true, name: true, content: true, productionId: true, hireId: true, pmId: true, createdById: true } } },
  }) : null;
  if (!k) return NextResponse.json({ error: "Choose one of your booked jobs" }, { status: 400 });
  if ((await prisma.crewExpense.count({ where: { pickId: k.id } })) >= MAX_CLAIMS) return NextResponse.json({ error: "That's a lot of expenses on one booking: call us and we'll sort it" }, { status: 409 });
  const { mileRate } = await expenseRates();
  const c = readClaim(b, mileRate);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const r = readReceipt(b.receipt);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (needsReceipt(c.data.kind) && !r.file) return NextResponse.json({ error: "Add a photo or PDF of the receipt" }, { status: 400 });
  const role = readPlan(k.plan.content).roles.find(x => x.id === k.roleId)?.role ?? "Crew";
  const saved = r.file ? await saveFile("crew-expenses", r.file.name, r.file.buffer, r.file.mime) : null;
  await prisma.crewExpense.create({
    data: {
      ...c.data, shift: c.data.shift ?? role, crewId: u.crew.id, pickId: k.id, productionId: k.plan.productionId, hireId: k.plan.hireId, source: "crew",
      ...(r.file && saved ? { receiptName: r.file.name, receiptMime: r.file.mime, receiptKey: saved.key, receiptData: saved.base64 } : {}),
    },
  });
  const to = k.plan.pmId ?? k.plan.createdById;
  if (to) {
    await notify([to], {
      kind: "crew_expense_sent", title: `${u.crew.name} sent an expense: ${KIND_LABEL[c.data.kind]}, £${c.data.amount.toFixed(2)}`,
      body: `${role} on ${k.plan.name} · ${c.data.description}`, link: "/crew-expenses",
    }).catch(() => null);
  }
  return NextResponse.json(await list(u.crew.id), { status: 201 });
}

export async function DELETE(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const id = Number(new URL(req.url).searchParams.get("id"));
  const e = Number.isInteger(id) ? await prisma.crewExpense.findFirst({ where: { id, crewId: u.crew.id } }) : null;
  if (!e) return NextResponse.json({ error: "That expense isn't one of yours" }, { status: 404 });
  if (e.status !== "submitted" && e.status !== "queried") return NextResponse.json({ error: "That one's already been dealt with: call us if it needs changing" }, { status: 409 });
  await prisma.crewExpense.delete({ where: { id: e.id } });
  await removeFile(e.receiptKey).catch(() => null);
  return NextResponse.json(await list(u.crew.id));
}
