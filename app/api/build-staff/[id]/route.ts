// Change or remove someone on a build's Staffing (status, head, days, dates, pieces, notes).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingFields } from "@/lib/staffing";
import { staffForWorkshop, staffingFor } from "@/lib/staffServer";
import { resyncOffer } from "@/lib/twsOffers";
import { syncTwsPoQuietly } from "@/lib/twsPay";

const load = (id: string) => (/^\d+$/.test(id) ? prisma.buildStaff.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, department: true, job: { select: { entityId: true } } } }) : null);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await load((await params).id);
  if (!b?.job.entityId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(b.job.entityId);
  if ("error" in who) return who.error;
  const f = bookingFields(await req.json().catch(() => ({})), false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (f.data.head) await prisma.buildStaff.updateMany({ where: { jobId: b.jobId, department: b.department, head: true, id: { not: b.id } }, data: { head: false } });
  await prisma.buildStaff.update({ where: { id: b.id }, data: f.data });
  if ("startDate" in f.data || "endDate" in f.data) await resyncOffer(b.id); // a sent offer follows the new dates
  else if ("status" in f.data) await syncTwsPoQuietly(b.id); // taken off: the TWS PO is cancelled
  return NextResponse.json(await staffingFor(b.jobId));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await load((await params).id);
  if (!b?.job.entityId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(b.job.entityId);
  if ("error" in who) return who.error;
  await prisma.buildStaff.delete({ where: { id: b.id } });
  return NextResponse.json(await staffingFor(b.jobId));
}
