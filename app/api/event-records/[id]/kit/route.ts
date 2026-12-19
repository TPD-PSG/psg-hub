// Events stage 2.2: Suppliers and kit's summary (kit, sub-hires, crew, hotels, haulage, power plan, passes,
// supplier schedule). GET for those who see the section; the power plan and passes changed by the events team.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { cleanPasses, cleanPower, roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { canEditSuppliers } from "@/lib/eventSuppliers";
import { kitJson } from "@/lib/eventKit";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "suppliers", await eventsRules())) return NextResponse.json({ error: "Suppliers and kit isn't part of your events role" }, { status: 403 });
  return NextResponse.json({ ...(await kitJson(got.event.id, got.event.productionId)), canEdit: canEditSuppliers(got.v.eventsRole) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditSuppliers(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team can change the power plan and passes" }, { status: 403 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const data: { powerPlan?: string; passes?: string } = {};
  if (b.power !== undefined) data.powerPlan = JSON.stringify(cleanPower(b.power));
  if (b.passes !== undefined) data.passes = JSON.stringify(cleanPasses(b.passes));
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data });
  return NextResponse.json({ ...(await kitJson(got.event.id, got.event.productionId)), canEdit: true });
}
