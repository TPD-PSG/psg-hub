// TWS Hub app (phone apps stage 8): what a scanned label is (a build piece or a stored piece).
import { NextResponse } from "next/server";
import { twsViewer, scanned } from "@/lib/twsApp";
import { parseScan, type ScannedRaw } from "@/lib/twsAppCore";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const v = await twsViewer(typeof b.space === "string" ? b.space : null);
  if (!v) return none();
  let s: ScannedRaw | null = parseScan(b.code);
  if (!s) return NextResponse.json({ error: "That isn't a TWS piece label" }, { status: 400 });
  if (s.kind === "token") { // a label printed from 10 Dec 2026: its link carries the piece's token
    const p = await prisma.buildPart.findUnique({ where: { publicToken: s.token }, select: { id: true, jobId: true, job: { select: { entity: { select: { slug: true } } } } } });
    if (!p?.job.entity?.slug) return NextResponse.json({ error: "That piece isn't there any more" }, { status: 404 });
    s = { kind: "part", slug: p.job.entity.slug, jobId: p.jobId, partId: p.id };
  }
  const r = await scanned(v, s);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
