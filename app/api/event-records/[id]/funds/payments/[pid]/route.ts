// Events stage 4.1: one supplier invoice or refund paid from client funds. PUT { do: "clientOk", by } records the
// client's approval and how it came; { do: "pay", paidAt?, paidRef? } marks it paid (approved first, and only if the
// funds are held); { do: "reject" }; { file, kind: invoice | receipt } attaches a document; otherwise its details while
// not paid (an amount over the limit goes back to the client). DELETE while not paid.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { fundsJson, loadFunds, readFundFile, saveFundFile } from "@/lib/eventFunds";
import { canPay, fundTotals, gbp, needsClient, readPayment } from "@/lib/eventFundsCore";

type P = { params: Promise<{ id: string; pid: string }> };
async function load(p: P["params"]) {
  const { id, pid } = await p;
  const got = await loadFunds(id, true);
  if ("error" in got) return got;
  const pay = await prisma.eventFundPayment.findFirst({ where: { id: Number(pid) || 0, eventRecordId: got.event.id } });
  if (!pay) return { error: NextResponse.json({ error: "That payment isn't on this event" }, { status: 404 }) };
  return { ...got, pay };
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const pay = got.pay;
  const label = `Client funds: ${pay.payee}${pay.reference ? ` inv ${pay.reference}` : ""}`;
  if (b.file !== undefined) {
    const f = readFundFile(b.file);
    if (!f || "error" in f) return NextResponse.json({ error: f ? f.error : "Choose the file" }, { status: 400 });
    if ((await prisma.eventFundFile.count({ where: { paymentId: pay.id } })) >= 10) return NextResponse.json({ error: "That's the most files a payment can have" }, { status: 400 });
    await saveFundFile(pay.id, b.kind === "receipt" ? "receipt" : "invoice", f);
  } else if (b.do === "clientOk") {
    if (pay.status !== "client") return NextResponse.json({ error: "It isn't waiting for the client" }, { status: 400 });
    const by = typeof b.by === "string" ? b.by.trim().slice(0, 160) : "";
    if (!by) return NextResponse.json({ error: "Say who approved it for the client, and how (e.g. Sam Smith by email)" }, { status: 400 });
    await prisma.eventFundPayment.update({ where: { id: pay.id }, data: { status: "approved", clientOkAt: new Date(), clientOkBy: by } });
    await audit({ area: "budget", action: "event_fund_client_ok", targetType: "production", targetId: got.event.productionId, label, detail: `${gbp(pay.amount)} · ${by}`, productionId: got.event.productionId });
  } else if (b.do === "pay") {
    if (pay.status !== "approved") return NextResponse.json({ error: pay.status === "client" ? "The client approves it first" : "It can't be paid as it stands" }, { status: 400 });
    const [calls, pays] = await Promise.all([prisma.eventFundCall.findMany({ where: { eventRecordId: got.event.id } }), prisma.eventFundPayment.findMany({ where: { eventRecordId: got.event.id } })]);
    const held = fundTotals(calls, pays).held;
    if (!canPay(held, pay.amount)) return NextResponse.json({ error: `Not enough held: ${gbp(held)} in the fund, ${gbp(pay.amount)} to pay. Call for more funds first.` }, { status: 400 });
    const at = typeof b.paidAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.paidAt) ? new Date(`${b.paidAt}T12:00:00Z`) : new Date();
    await prisma.eventFundPayment.update({ where: { id: pay.id }, data: { status: "paid", paidAt: at, paidRef: typeof b.paidRef === "string" ? b.paidRef.trim().slice(0, 80) || null : null } });
    await audit({ area: "budget", action: "event_fund_paid", targetType: "production", targetId: got.event.productionId, label, detail: gbp(pay.amount), productionId: got.event.productionId });
  } else if (b.do === "reject") {
    if (pay.status === "paid") return NextResponse.json({ error: "It's been paid" }, { status: 400 });
    await prisma.eventFundPayment.update({ where: { id: pay.id }, data: { status: "rejected" } });
  } else {
    if (pay.status === "paid") return NextResponse.json({ error: "It's been paid: it stays as it is" }, { status: 400 });
    const f = readPayment(b, false);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    const rec = await prisma.eventRecord.findUnique({ where: { id: got.event.id }, select: { fundLimit: true } });
    const amount = f.amount ?? pay.amount;
    // A bigger amount over the limit goes back to the client
    const back = f.amount !== undefined && f.amount > pay.amount && needsClient(amount, rec?.fundLimit ?? null, pay.kind) && pay.status !== "rejected";
    await prisma.eventFundPayment.update({ where: { id: pay.id }, data: { ...f, ...(back ? { status: "client", clientOkAt: null, clientOkBy: null } : {}) } });
  }
  return NextResponse.json(await fundsJson(got.event.id, got.v.eventsRole));
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  if (got.pay.status === "paid") return NextResponse.json({ error: "It's been paid: it stays on the statement" }, { status: 400 });
  await prisma.eventFundPayment.delete({ where: { id: got.pay.id } });
  return NextResponse.json(await fundsJson(got.event.id, got.v.eventsRole));
}
