// Events stage 1.2 (19 Dec 2026): "Production managed by PSG". Ticking it puts the event's production row in
// Productions (one shared record, Toby 19 Dec), so its schedule, crew, contacts, budget, H&S and haulage are
// the same on both sides. Unticking takes it out of Productions again; nothing is deleted.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent, eventJson } from "@/lib/events";
import { audit } from "@/lib/audit";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  if (!["lead", "director"].includes(got.v.eventsRole ?? "")) return NextResponse.json({ error: "Only the events lead or a director can turn production management on or off" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (typeof body?.on !== "boolean") return NextResponse.json({ error: "Say whether production management is on" }, { status: 400 });
  const pm = typeof body.productionManager === "string" ? body.productionManager.trim().slice(0, 120) || null : undefined;
  const e = got.event, on: boolean = body.on;
  if (on === e.pmManaged && pm === undefined) return NextResponse.json(await eventJson(e));
  await prisma.$transaction([
    prisma.eventRecord.update({ where: { id: e.id }, data: { pmManaged: on, ...(on !== e.pmManaged ? { pmOnAt: on ? new Date() : null } : {}) } }),
    prisma.production.update({ where: { id: e.productionId }, data: { eventOnly: !on, ...(pm !== undefined ? { productionManager: pm } : {}) } }),
  ]);
  if (on !== e.pmManaged) await audit({ area: "productions", action: on ? "production management turned on for an event" : "production management turned off for an event", targetType: "production", targetId: e.productionId, productionId: e.productionId, label: e.production.name });
  const again = await requireEvent(id);
  return "error" in again ? again.error : NextResponse.json(await eventJson(again.event));
}
