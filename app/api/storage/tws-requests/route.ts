// Storage, stage 6 (10 Dec 2026): the storage team's side of TWS requests.
//  GET: every request (newest first) and the usable spaces to pick from
//  POST { id, action: "approve" | "offer" | "decline", spaceId?, weeklyRate?, reply? }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { allTwsRequests, approveTwsRequest, declineTwsRequest, offerTwsSpace, twsError, TwsInputError } from "@/lib/storageTwsServer";

export const dynamic = "force-dynamic";

const usable = () => prisma.storageSpace.findMany({ where: { planned: false, outOfUse: false }, select: { id: true, code: true, kind: true }, orderBy: { code: "asc" } });

export async function GET() {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const [requests, spaces] = await Promise.all([allTwsRequests(), usable()]);
  return NextResponse.json({ requests, spaces });
}

export async function POST(req: NextRequest) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Number(b.id);
  const reply = typeof b.reply === "string" && b.reply.trim() ? b.reply.trim().slice(0, 500) : null;
  const spaceId = Number(b.spaceId) > 0 ? Number(b.spaceId) : null;
  try {
    if (!Number.isInteger(id) || id <= 0) throw new TwsInputError("Not found");
    if (b.action === "approve") {
      const booking = await approveTwsRequest(id, v.userId, { spaceId, weeklyRate: Number(b.weeklyRate) || null, reply });
      return NextResponse.json({ booking, requests: await allTwsRequests() });
    }
    if (b.action === "offer") {
      if (!spaceId) throw new TwsInputError("Pick the space to offer");
      await offerTwsSpace(id, v.userId, spaceId, reply);
    } else if (b.action === "decline") {
      if (!reply) throw new TwsInputError("Say why, so TWS knows");
      await declineTwsRequest(id, v.userId, reply);
    } else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    return NextResponse.json({ requests: await allTwsRequests() });
  } catch (e) { return twsError(e); }
}
