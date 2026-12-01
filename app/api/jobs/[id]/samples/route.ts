// A build's scenic samples (TWS stage rework step 3): staff see every sample with its recipe,
// method, images and rounds; they add samples to the build's pieces.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffSamples, jobForStaff } from "@/lib/sampleServer";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await jobForStaff((await params).id);
  if ("error" in o) return o.error;
  return NextResponse.json(await staffSamples(o.job.id));
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await jobForStaff((await params).id);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const name = text(b.name, 120)?.replace(/\s+/g, " ");
  if (!name) return NextResponse.json({ error: "Name the sample, e.g. Aged brick" }, { status: 400 });
  const partId = b.partId == null || b.partId === "" ? null : Number(b.partId);
  if (partId !== null && !(await prisma.buildPart.count({ where: { id: partId, jobId: o.job.id } }))) return NextResponse.json({ error: "Pick one of this build's pieces" }, { status: 400 });
  await prisma.buildSample.create({ data: { jobId: o.job.id, partId, name, recipe: text(b.recipe, 4000), method: text(b.method, 4000), createdById: o.who.userId } });
  return NextResponse.json(await staffSamples(o.job.id), { status: 201 });
}
