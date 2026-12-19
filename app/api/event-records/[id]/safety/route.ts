// Events stage 2.3: Safety and licensing. GET for those who see the section; the EMP's parts and the numbers
// changed by the events lead, PM and directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { cleanEmp, cleanNumbers, roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { canEditSafety, safetyJson } from "@/lib/eventSafety";
import { audit } from "@/lib/audit";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "safety", await eventsRules())) return NextResponse.json({ error: "Safety and licensing isn't part of your events role" }, { status: 403 });
  return NextResponse.json({ ...(await safetyJson(got.event.id, got.event.productionId)), canEdit: canEditSafety(got.v.eventsRole) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditSafety(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team can change safety and licensing" }, { status: 403 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const data: { emp?: string; safetyNumbers?: string } = {};
  if (b.emp !== undefined) {
    const emp = cleanEmp(b.emp, got.event.eventType);
    data.emp = JSON.stringify(emp.map(({ key, title, status, note }) => ({ key, title, status, note })));
  }
  if (b.numbers !== undefined) data.safetyNumbers = JSON.stringify(cleanNumbers(b.numbers));
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data });
  await audit({ area: "productions", action: "event safety changed", targetType: "production", targetId: got.event.productionId, productionId: got.event.productionId, label: data.emp ? "EMP" : "Numbers per day" });
  return NextResponse.json({ ...(await safetyJson(got.event.id, got.event.productionId)), canEdit: true });
}
