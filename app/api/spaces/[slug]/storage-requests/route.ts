// Storage, stage 6 (10 Dec 2026): the workshop (TWS) asking PSG Storage for a space.
//  GET ?from=&until=: the spaces as TWS may see them (free for those dates, in use, or theirs), their
//    requests and their builds to pick from
//  POST: ask for a space (or an inside bay) for dates and a build
//  PATCH { id, action: "accept" | "withdraw" }: take the space PSG offered, or withdraw / turn it down
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseTwsRequest } from "@/lib/storageTwsCore";
import { acceptTwsOffer, createTwsRequest, requestsForSpace, spacesForTws, twsError, twsMember, withdrawTwsRequest } from "@/lib/storageTwsServer";
import { storageRates } from "@/lib/storageBookingServer";

export const dynamic = "force-dynamic";

const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);

async function view(entityId: number, when: { start: Date; end: Date } | null) {
  const [spaces, requests, jobs, rates] = await Promise.all([
    spacesForTws(when), requestsForSpace(entityId),
    prisma.job.findMany({ where: { entityId, status: { notIn: ["cancelled", "complete"] } }, select: { id: true, number: true, title: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    storageRates(),
  ]);
  return { spaces, requests, jobs, twsPct: rates.twsPct };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const m = await twsMember((await params).slug);
  if ("error" in m) return m.error;
  const from = day(req.nextUrl.searchParams.get("from")), until = day(req.nextUrl.searchParams.get("until"));
  return NextResponse.json(await view(m.space.id, from && until && until >= from ? { start: from, end: until } : null));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const m = await twsMember((await params).slug);
  if ("error" in m) return m.error;
  try {
    const f = parseTwsRequest((await req.json().catch(() => ({}))) as Record<string, unknown>);
    const request = await createTwsRequest(m.space.id, m.userId, f);
    return NextResponse.json({ request, ...(await view(m.space.id, null)) }, { status: 201 });
  } catch (e) { return twsError(e); }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const m = await twsMember((await params).slug);
  if ("error" in m) return m.error;
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  const id = Number(b.id);
  try {
    if (b.action === "accept") await acceptTwsOffer(id, m.space.id);
    else if (b.action === "withdraw") await withdrawTwsRequest(id, m.space.id);
    else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    return NextResponse.json(await view(m.space.id, null));
  } catch (e) { return twsError(e); }
}
