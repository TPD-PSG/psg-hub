// Events stage 4.2: the client approves a supplier invoice over the event's limit from their login
// ({ do: "approve" }), or queries it ({ do: "query", comment }: it goes to the team as a message).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { audit } from "@/lib/audit";
import { allowUse } from "@/lib/rate-limit";
import { gbp } from "@/lib/eventFundsCore";
import { clientEvent, clientEventJson, eventClientViewer, eventTeamIds } from "@/lib/eventClient";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const c = await eventClientViewer();
  if ("error" in c) return c.error;
  const { id, pid } = await params;
  const e = await clientEvent(c, id);
  const pay = e ? await prisma.eventFundPayment.findFirst({ where: { id: Number(pid) || 0, eventRecordId: e.id } }) : null;
  if (!e || !pay) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!allowUse(`event-client-fund:${c.userId}`, 30, 60 * 60 * 1000)) return NextResponse.json({ error: "Too many at once: try again later" }, { status: 429 });
  if (pay.status !== "client") return NextResponse.json({ error: "It isn't waiting for your approval" }, { status: 400 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const what = `${pay.payee} invoice${pay.reference ? ` ${pay.reference}` : ""} (${gbp(pay.amount)})`;
  const link = `/events/${e.id}?section=funds`;
  if (b.do === "approve") {
    // Only if it's still waiting: two people approving at once is one approval
    const n = await prisma.eventFundPayment.updateMany({ where: { id: pay.id, status: "client" }, data: { status: "approved", clientOkAt: new Date(), clientOkBy: `${c.name}, from their client login` } });
    if (n.count) {
      await notify(await eventTeamIds(e.id), { kind: "event_client_update", title: `${c.name} approved the ${what}`, body: "It can be paid once the funds are held.", link });
      await audit({ area: "budget", action: "event_fund_client_ok", targetType: "production", targetId: e.productionId, label: `Client funds: ${pay.payee}`, detail: `${gbp(pay.amount)} · ${c.name} (client login)`, productionId: e.productionId });
    }
  } else if (b.do === "query") {
    const comment = typeof b.comment === "string" ? b.comment.trim().slice(0, 2000) : "";
    if (!comment) return NextResponse.json({ error: "What's your question about it?" }, { status: 400 });
    await prisma.eventClientMessage.create({ data: { eventRecordId: e.id, fromClient: true, userId: c.userId, name: c.name, body: `About the ${what}: ${comment}` } });
    await notify(await eventTeamIds(e.id), { kind: "event_client_update", title: `${c.name} has a question about the ${what}`, body: comment.slice(0, 300), link: `/events/${e.id}?section=clientview` });
  } else return NextResponse.json({ error: "Approve it, or ask about it" }, { status: 400 });
  return NextResponse.json(await clientEventJson(e.id));
}
