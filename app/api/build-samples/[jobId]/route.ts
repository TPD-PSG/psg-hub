// A build's samples for its people outside /api/jobs (which is PSG staff only), so staff logins can
// use it from My work. The scenic team booked on the build (and PSG staff) get the full samples
// view, and add samples here (POST); other heads of department see what's been sent to the
// designer, read-only (1 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { sentSamples, jobForSampler, samplesFor } from "@/lib/sampleServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const id = (await params).jobId;
  const o = await jobForSampler(id);
  if (!("error" in o)) return NextResponse.json({ ...(await samplesFor(o.job.id, o.staff)), canEdit: true });
  // Not on the scenic team: a head of department sees what's been sent, read-only
  const w = await workerFor(Number(id));
  if ("error" in w) return w.error;
  const head = w.email ? await prisma.buildStaff.count({ where: { jobId: w.job.id, head: true, profile: { email: w.email, archived: false } } }) : 0;
  if (!head) return NextResponse.json({ error: "Heads of department and the scenic team on the build see its samples" }, { status: 403 });
  return NextResponse.json({ samples: await sentSamples(w.job.id), canEdit: false });
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const o = await jobForSampler((await params).jobId);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const name = text(b.name, 120)?.replace(/\s+/g, " ");
  if (!name) return NextResponse.json({ error: "Name the sample, e.g. Aged brick" }, { status: 400 });
  const partId = b.partId == null || b.partId === "" ? null : Number(b.partId);
  if (partId !== null && !(await prisma.buildPart.count({ where: { id: partId, jobId: o.job.id } }))) return NextResponse.json({ error: "Pick one of this build's pieces" }, { status: 400 });
  await prisma.buildSample.create({ data: { jobId: o.job.id, partId, name, recipe: text(b.recipe, 4000), method: text(b.method, 4000), createdById: o.who.userId } });
  return NextResponse.json({ ...(await samplesFor(o.job.id, o.staff)), canEdit: true }, { status: 201 });
}
