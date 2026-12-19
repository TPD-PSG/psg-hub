// Events stage 4.5: an event's wrap-up. GET it; PUT the debrief and after-the-event list; POST { rating } rates a
// supplier or crew, { action: "extras" } sends the agreed extras to Finance, "close" closes the event, "reopen"
// opens it again, "rebook" pencils the same event next year.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/clientPortal";
import { financeUserIds } from "@/lib/eventFeeWarn";
import { copyEvent } from "@/lib/eventSources";
import { canCloseEvent, loadWrap, wrapData, wrapJson } from "@/lib/eventWrap";
import { nextYear, patchWrap, readRating, readWrapJson } from "@/lib/eventWrapCore";

type P = { params: Promise<{ id: string }> };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function GET(_req: NextRequest, { params }: P) {
  const got = await loadWrap((await params).id, false);
  if ("error" in got) return got.error;
  return NextResponse.json(await wrapJson(got.event.id, got.v.eventsRole));
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await loadWrap((await params).id, true);
  if ("error" in got) return got.error;
  const e = await prisma.eventRecord.findUnique({ where: { id: got.event.id }, select: { wrap: true, status: true } });
  if (e?.status === "closed") return NextResponse.json({ error: "The event is closed: open it again to change the wrap-up" }, { status: 400 });
  const w = patchWrap(readWrapJson(e?.wrap), ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in w) return NextResponse.json({ error: w.error }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data: { wrap: JSON.stringify(w) } });
  return NextResponse.json(await wrapJson(got.event.id, got.v.eventsRole));
}

export async function POST(req: NextRequest, { params }: P) {
  const got = await loadWrap((await params).id, true);
  if ("error" in got) return got.error;
  const { event, v } = got;
  const role = v.eventsRole;
  const me = (await auth())?.user?.name ?? "Someone";
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const name = event.production.name;
  const link = `/events/${event.id}?section=wrap`;
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

  if (b.rating) {
    const r = readRating(b.rating as Record<string, unknown>);
    if ("error" in r) return bad(r.error);
    if (r.supplierId && !(await prisma.supplier.findUnique({ where: { id: r.supplierId }, select: { id: true } }))) return bad("That supplier isn't in the Hub");
    await prisma.eventRating.upsert({
      where: { eventRecordId_kind_name: { eventRecordId: event.id, kind: r.kind, name: r.name } },
      create: { eventRecordId: event.id, ...r, byUserId: v.userId, byName: me },
      update: { score: r.score, note: r.note, supplierId: r.supplierId, byUserId: v.userId, byName: me },
    });
    // A supplier in the Hub's list: their register rating for this job moves too
    if (r.kind === "supplier" && r.supplierId) {
      const score = Math.max(1, Math.min(5, Math.round(r.score)));
      await prisma.supplierRating.upsert({
        where: { supplierId_productionId_byUserId: { supplierId: r.supplierId, productionId: event.productionId, byUserId: v.userId } },
        create: { supplierId: r.supplierId, productionId: event.productionId, score, note: r.note, byUserId: v.userId, byName: me },
        update: { score, note: r.note, byName: me },
      });
    }
    return NextResponse.json(await wrapJson(event.id, role), { status: 201 });
  }

  const d = await wrapData(event.id);
  if (!d) return bad("Not found", 404);
  if (b.action === "extras") {
    if (!canCloseEvent(role)) return bad("Only the events lead, Finance and directors send extras to Finance", 403);
    if (!d.extras.toSend.length) return bad("There are no agreed extras to send");
    const all = d.extras.items.map(x => ({ id: x.id, title: x.title, amount: x.amount }));
    await prisma.eventRecord.update({ where: { id: event.id }, data: { extrasSent: JSON.stringify(all), extrasSentAt: new Date(), extrasSentBy: me } });
    const total = d.extras.toSend.reduce((t, x) => t + x.amount, 0);
    const fin = await financeUserIds();
    if (fin.length) await notify(fin, { kind: "event_wrap_finance", title: `Extras to invoice: ${name}`, body: `${d.extras.toSend.length} agreed extra${d.extras.toSend.length === 1 ? "" : "s"}, ${gbp(total)} before VAT: ${d.extras.toSend.map(x => `${x.title} (${gbp(x.amount)})`).join("; ")}. Sent by ${me}.`, link });
    await audit({ area: "productions", action: "event extras to finance", targetType: "production", targetId: event.productionId, productionId: event.productionId, label: name, detail: `${d.extras.toSend.length} · ${gbp(total)}` });
  } else if (b.action === "close") {
    if (!canCloseEvent(role)) return bad("Only the events lead, Finance and directors close an event", 403);
    if (d.blockers.length) return bad(d.blockers.join(". "));
    await prisma.eventRecord.update({ where: { id: event.id }, data: { status: "closed", closedAt: new Date(), closedBy: me, closeMargin: d.margin.pct } });
    const fin = await financeUserIds();
    const body = `Margin ${d.margin.pct ?? "–"}% (${gbp(d.margin.profit)} on ${gbp(d.margin.income)}), client score ${d.wrap.clientScore}/10. Budget ${gbp(d.budget.budget)}, actual ${gbp(d.budget.actual)}. Closed by ${me}.`;
    if (fin.length) await notify(fin, { kind: "event_wrap_finance", title: `Event closed: ${name}`, body, link });
    await audit({ area: "productions", action: "event closed", targetType: "production", targetId: event.productionId, productionId: event.productionId, label: name, detail: body });
  } else if (b.action === "reopen") {
    if (role !== "lead" && role !== "director") return bad("Only the events lead and directors open a closed event", 403);
    if (d.e.status !== "closed") return bad("It isn't closed");
    await prisma.eventRecord.update({ where: { id: event.id }, data: { status: "wrap", closedAt: null, closedBy: null, closeMargin: null } });
    await audit({ area: "productions", action: "event reopened", targetType: "production", targetId: event.productionId, productionId: event.productionId, label: name });
  } else if (b.action === "rebook") {
    if (d.rebook) return bad("Next year is already pencilled");
    const src = await prisma.eventRecord.findUnique({ where: { id: event.id }, select: { liveStart: true, liveEnd: true, production: { select: { startDate: true, endDate: true } } } });
    const made = await copyEvent(v, event.id, {
      name: name.replace(/\b(20\d\d)\b/, m => String(Number(m) + 1)) === name ? `${name} (next year)` : name.replace(/\b(20\d\d)\b/, m => String(Number(m) + 1)),
      buildStart: nextYear(src?.production.startDate), liveStart: nextYear(src?.liveStart), liveEnd: nextYear(src?.liveEnd), derigEnd: nextYear(src?.production.endDate),
    });
    if ("error" in made) return bad(made.error, made.status ?? 400);
    await prisma.eventRecord.update({ where: { id: event.id }, data: { rebookId: made.id } });
  } else return bad("Choose what to do");
  return NextResponse.json(await wrapJson(event.id, role));
}
