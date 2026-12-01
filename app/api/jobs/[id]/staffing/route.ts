// A build's Staffing stage (TWS stage rework step 2): who's on it by department (a head and
// staff), contacted / pencil / booked, their days and pieces, and quoted vs assigned days.
// PSG staff who can open the build's workshop space.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingFields } from "@/lib/staffing";
import { staffForWorkshop, staffingFor } from "@/lib/staffServer";

async function open(id: string) {
  const job = /^\d+$/.test(id) ? await prisma.job.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true } }) : null;
  if (!job?.entityId) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const who = await staffForWorkshop(job.entityId);
  if ("error" in who) return who;
  return { job: { id: job.id, entityId: job.entityId }, who };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  return NextResponse.json(await staffingFor(o.job.id));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  const f = bookingFields(await req.json().catch(() => ({})), true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const p = await prisma.staffProfile.findUnique({ where: { id: f.data.profileId as number }, select: { entityId: true, archived: true } });
  if (!p || p.entityId !== o.job.entityId) return NextResponse.json({ error: "Pick someone from this workshop's staff" }, { status: 400 });
  if (p.archived) return NextResponse.json({ error: "They're not in use" }, { status: 400 });
  if (await prisma.buildStaff.count({ where: { jobId: o.job.id, profileId: f.data.profileId as number, department: f.data.department as string } })) return NextResponse.json({ error: "They're already on this department" }, { status: 409 });
  // One head per department: a new head takes over
  if (f.data.head) await prisma.buildStaff.updateMany({ where: { jobId: o.job.id, department: f.data.department as string, head: true }, data: { head: false } });
  await prisma.buildStaff.create({ data: { ...(f.data as { profileId: number; department: string }), jobId: o.job.id } });
  return NextResponse.json(await staffingFor(o.job.id), { status: 201 });
}
