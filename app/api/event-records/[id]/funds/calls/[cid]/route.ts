// Events stage 4.1: one funds call. PUT { status: sent | received, receivedAmount?, receivedAt?, reference? } or its
// details while not received; DELETE while not received.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { fundsJson, loadFunds } from "@/lib/eventFunds";
import { readCall } from "@/lib/eventFundsCore";
import { notify } from "@/lib/clientPortal";
import { eventTeamIds } from "@/lib/eventClient";
import { financeUserIds } from "@/lib/eventFeeWarn";

type P = { params: Promise<{ id: string; cid: string }> };
async function load(p: P["params"]) {
  const { id, cid } = await p;
  const got = await loadFunds(id, true);
  if ("error" in got) return got;
  const call = await prisma.eventFundCall.findFirst({ where: { id: Number(cid) || 0, eventRecordId: got.event.id } });
  if (!call) return { error: NextResponse.json({ error: "That funds call isn't on this event" }, { status: 404 }) };
  return { ...got, call };
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.status === "received") {
    const amt = b.receivedAmount === undefined || b.receivedAmount === "" ? got.call.amount : Number(b.receivedAmount);
    if (!Number.isFinite(amt) || amt <= 0) return NextResponse.json({ error: "How much came in?" }, { status: 400 });
    const at = typeof b.receivedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.receivedAt) ? new Date(`${b.receivedAt}T12:00:00Z`) : new Date();
    await prisma.eventFundCall.update({ where: { id: got.call.id }, data: { status: "received", receivedAmount: Math.round(amt * 100) / 100, receivedAt: at, reference: typeof b.reference === "string" ? b.reference.trim().slice(0, 80) || got.call.reference : got.call.reference } });
    await audit({ area: "budget", action: "event_fund_received", targetType: "production", targetId: got.event.productionId, label: `Client funds: ${got.call.label} received`, detail: `£${amt}`, productionId: got.event.productionId });
    // Stage 5.2: the events team and Finance hear funds are in (not whoever marked it)
    const to = [...new Set([...(await eventTeamIds(got.event.id)), ...(await financeUserIds())])].filter(u => u !== got.v.userId);
    if (to.length) await notify(to, { kind: "event_funds_received", title: `Client funds in: ${got.event.production.name}`.slice(0, 160), body: `${got.call.label}: £${(Math.round(amt * 100) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 })} received.`, link: `/events/${got.event.id}?section=funds` });
  } else if (b.status === "sent" || b.status === "draft") {
    if (got.call.status === "received") return NextResponse.json({ error: "It's been received: it stays on the statement" }, { status: 400 });
    await prisma.eventFundCall.update({ where: { id: got.call.id }, data: { status: b.status, sentAt: b.status === "sent" ? new Date() : null } });
  } else {
    if (got.call.status === "received") return NextResponse.json({ error: "It's been received: it stays as it is" }, { status: 400 });
    const c = readCall(b, false);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    await prisma.eventFundCall.update({ where: { id: got.call.id }, data: c });
  }
  return NextResponse.json(await fundsJson(got.event.id, got.v.eventsRole));
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  if (got.call.status === "received") return NextResponse.json({ error: "It's been received: it stays on the statement" }, { status: 400 });
  await prisma.eventFundCall.delete({ where: { id: got.call.id } });
  return NextResponse.json(await fundsJson(got.event.id, got.v.eventsRole));
}
