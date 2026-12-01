// A build's Delivery dashboard (outside /api/jobs so staff logins on the build, such as the
// loading crew, can see it). POST { kind: "crew" | "trailer", ... } adds a loading crew member or a
// trailer (PSG staff).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { deliveryView } from "@/lib/deliveryServer";
import { crewFields, trailerFields } from "@/lib/delivery";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  return NextResponse.json(await deliveryView(w));
}

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  if (!w.staff) return NextResponse.json({ error: "PSG staff plan the delivery" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.kind === "crew") {
    // From the staff list: their name and contact details come with them
    let profileId: number | null = null;
    if (b.profileId) {
      const p = await prisma.staffProfile.findFirst({ where: { id: Number(b.profileId) || 0, entityId: w.job.entityId, archived: false }, select: { id: true, name: true, phone: true, email: true } });
      if (!p) return NextResponse.json({ error: "Pick someone from this workshop's staff" }, { status: 400 });
      profileId = p.id;
      b.name = b.name || p.name; b.phone = b.phone || p.phone; b.email = b.email || p.email;
    }
    const f = crewFields(b, true);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    await prisma.deliveryCrew.create({ data: { jobId: w.job.id, profileId, ...(f.data as { name: string }) } });
  } else if (b.kind === "trailer") {
    const f = trailerFields(b, true);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    await prisma.deliveryTrailer.create({ data: { jobId: w.job.id, ...(f.data as { trailer: string }) } });
  } else return NextResponse.json({ error: "A crew member or a trailer" }, { status: 400 });
  return NextResponse.json(await deliveryView(w), { status: 201 });
}
