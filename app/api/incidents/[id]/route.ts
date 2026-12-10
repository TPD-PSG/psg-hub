import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { INCIDENT_INCLUDE, readFollowUp } from "@/lib/incidents";
import { incidentFor } from "@/lib/incidentRoute";
import { linkRa } from "@/lib/hsIncidents";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const r = await incidentFor((await params).id, "view");
  if ("error" in r) return r.error;
  return NextResponse.json(await prisma.incident.findUnique({ where: { id: r.inc.id }, include: INCIDENT_INCLUDE }));
}

// Follow-up: investigation, root cause, severity, RIDDOR. Closed reports are reopened first.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const r = await incidentFor((await params).id, "manage");
  if ("error" in r) return r.error;
  if (r.inc.status === "closed") return NextResponse.json({ error: "This report is closed. Reopen it to change it." }, { status: 409 });
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  // Stage 6 (group H&S): link the risk assessment it touches, which reopens it for review
  if ("raId" in body) {
    const linked = await linkRa(r.inc.id, body.raId == null || body.raId === "" ? null : Number(body.raId), r.userId);
    if ("error" in linked) return NextResponse.json({ error: linked.error }, { status: 400 });
    if (Object.keys(body).length === 1) return NextResponse.json(await prisma.incident.findUnique({ where: { id: r.inc.id }, include: INCIDENT_INCLUDE }));
  }
  const data = readFollowUp(body, r.inc.occurredAt);
  // Writing up an investigation moves an open report on
  if (r.inc.status === "open" && (data.investigation || data.rootCause) && !data.status) data.status = "investigating";
  const updated = await prisma.incident.update({ where: { id: r.inc.id }, data, include: INCIDENT_INCLUDE });
  return NextResponse.json(updated);
}

// Only an H&S lead can delete a report (e.g. a duplicate or a test); the page confirms first
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const r = await incidentFor((await params).id, "lead");
  if ("error" in r) return r.error;
  await prisma.incident.delete({ where: { id: r.inc.id } });
  return NextResponse.json({ ok: true });
}
