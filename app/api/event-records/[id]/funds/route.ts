// Events stage 4.1: client funds. GET the fund (?csv=1 for the statement as a spreadsheet); PUT { limit } sets the
// client's approval limit (events lead, directors), PUT { signOff: { by } } records the final statement signed off,
// PUT { signOff: null } clears it; POST { call } adds a funds call, POST { payment, file? } a supplier invoice or
// refund (over the limit it waits for the client).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { fundsJson, loadFunds, readFundFile, saveFundFile } from "@/lib/eventFunds";
import { gbp, needsClient, readCall, readPayment, statementCsv } from "@/lib/eventFundsCore";
import { notify } from "@/lib/clientPortal";
import { clientUserIds, eventTeamIds } from "@/lib/eventClient";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await loadFunds((await params).id, false);
  if ("error" in got) return got.error;
  const j = await fundsJson(got.event.id, got.v.eventsRole);
  if (new URL(req.url).searchParams.get("csv") === "1") {
    return new NextResponse(statementCsv(j.statement), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="client-fund-statement-${got.event.id}.csv"` } });
  }
  return NextResponse.json(j);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await loadFunds((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.limit !== undefined) {
    if (got.v.eventsRole !== "lead" && got.v.eventsRole !== "director") return NextResponse.json({ error: "The events lead or a director sets the client's approval limit" }, { status: 403 });
    const n = Number(b.limit);
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return NextResponse.json({ error: "The limit is an amount from £0" }, { status: 400 });
    await prisma.eventRecord.update({ where: { id: got.event.id }, data: { fundLimit: Math.round(n * 100) / 100 } });
    await audit({ area: "budget", action: "event_fund_limit", targetType: "production", targetId: got.event.productionId, label: "Client funds approval limit", detail: `£${n}`, productionId: got.event.productionId });
  } else if (b.signOff !== undefined) {
    const by = b.signOff && typeof (b.signOff as { by?: unknown }).by === "string" ? (b.signOff as { by: string }).by.trim().slice(0, 160) : "";
    if (b.signOff !== null && !by) return NextResponse.json({ error: "Say who signed the statement off, and how" }, { status: 400 });
    await prisma.eventRecord.update({ where: { id: got.event.id }, data: b.signOff === null ? { fundSignedOffAt: null, fundSignedOffBy: null } : { fundSignedOffAt: new Date(), fundSignedOffBy: by } });
  } else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  return NextResponse.json(await fundsJson(got.event.id, got.v.eventsRole));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await loadFunds((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.call) {
    const c = readCall(b.call as Record<string, unknown>, true);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    if ((await prisma.eventFundCall.count({ where: { eventRecordId: got.event.id } })) >= 40) return NextResponse.json({ error: "That's the most funds calls an event can have" }, { status: 400 });
    await prisma.eventFundCall.create({ data: { eventRecordId: got.event.id, label: c.label!, amount: c.amount!, dueKind: c.dueKind ?? (c.dueDate ? "date" : "on_booking"), dueDate: c.dueDate ?? null, reference: c.reference ?? null, createdById: got.v.userId } });
  } else if (b.payment) {
    const p = readPayment(b.payment as Record<string, unknown>, true);
    if ("error" in p) return NextResponse.json({ error: p.error }, { status: 400 });
    const file = readFundFile(b.file);
    if (file && "error" in file) return NextResponse.json({ error: file.error }, { status: 400 });
    if ((await prisma.eventFundPayment.count({ where: { eventRecordId: got.event.id } })) >= 300) return NextResponse.json({ error: "That's the most payments an event can have" }, { status: 400 });
    const rec = await prisma.eventRecord.findUnique({ where: { id: got.event.id }, select: { fundLimit: true } });
    const kind = p.kind ?? "supplier";
    const made = await prisma.eventFundPayment.create({ data: { eventRecordId: got.event.id, kind, supplierId: p.supplierId ?? null, payee: p.payee!, what: p.what ?? null, reference: p.reference ?? null, amount: p.amount!, dueDate: p.dueDate ?? null, notes: p.notes ?? null, status: needsClient(p.amount!, rec?.fundLimit ?? null, kind) ? "client" : "approved", createdById: got.v.userId } });
    if (file) await saveFundFile(made.id, "invoice", file);
    // Stage 4.2: the client approves it from their login
    if (made.status === "client") await notify(await clientUserIds(got.event.id), { kind: "event_for_client", title: `An invoice to approve: ${made.payee} · ${gbp(made.amount)}`, body: got.event.production.name, link: `/my-events?e=${got.event.id}` });
    // Stage 5.2: and the events team know it's waiting on the client (not whoever added it)
    if (made.status === "client") { const to = (await eventTeamIds(got.event.id)).filter(u => u !== got.v.userId); if (to.length) await notify(to, { kind: "event_funds_waiting", title: `Waiting on the client: ${made.payee} · ${gbp(made.amount)}`.slice(0, 160), body: `${got.event.production.name}: over the approval limit, so the client approves it from their login before it's paid.`, link: `/events/${got.event.id}?section=funds` }); }
  } else return NextResponse.json({ error: "Add a funds call or a payment" }, { status: 400 });
  return NextResponse.json(await fundsJson(got.event.id, got.v.eventsRole), { status: 201 });
}
