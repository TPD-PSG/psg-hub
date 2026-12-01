// A build's pieces on the Packaged stage (outside /api/jobs so staff logins on the build can use
// it): packaging, storage, labels and the to-be-loaded list. PATCH changes the label settings (PSG
// staff); POST { printed: [pieceIds] } notes that their labels were printed.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { packagesView } from "@/lib/packageServer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  return NextResponse.json(await packagesView(w));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  if (!w.staff) return NextResponse.json({ error: "PSG staff set up the labels" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const data: Record<string, unknown> = {};
  if ("labelTitle" in b) data.labelTitle = text(b.labelTitle, 80);
  if ("labelSubtitle" in b) data.labelSubtitle = text(b.labelSubtitle, 60);
  await prisma.job.update({ where: { id: w.job.id }, data });
  return NextResponse.json(await packagesView(w));
}

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  const b = await req.json().catch(() => ({}));
  const ids = Array.isArray(b.printed) ? b.printed.map(Number).filter(Number.isInteger).slice(0, 500) : [];
  if (!ids.length) return NextResponse.json({ error: "Which labels were printed?" }, { status: 400 });
  await prisma.piecePackage.updateMany({ where: { partId: { in: ids }, part: { jobId: w.job.id }, completedAt: null }, data: { labelPrintedAt: new Date() } });
  return NextResponse.json(await packagesView(w));
}
