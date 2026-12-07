// Replacing TeamTrack, TWS stage part d (7 Dec 2026): confirm the days someone worked in a week, so they
// can invoice them. The build lead of their department or a workshop manager, once the week has started.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForWorkshop, staffingFor } from "@/lib/staffServer";
import { confirmWeek, mayConfirm } from "@/lib/twsPay";
import { readConfirmedDays } from "@/lib/twsPayCore";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const b = /^\d+$/.test(id) ? await prisma.buildStaff.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, job: { select: { entityId: true } } } }) : null;
  if (!b?.job.entityId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(b.job.entityId);
  if ("error" in who) return who.error;
  if (!(await mayConfirm(who, b.id))) return NextResponse.json({ error: "Only the build lead or a workshop manager confirms days" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const monday = typeof body.monday === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.monday) ? body.monday : null;
  const days = readConfirmedDays(body.days);
  if (!monday || days === null) return NextResponse.json({ error: "Say which week and how many days (0 to 7)" }, { status: 400 });
  const r = await confirmWeek(b.id, monday, days, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await staffingFor(b.jobId));
}
