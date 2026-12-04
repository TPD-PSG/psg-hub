// A won tender becomes a BD deal (brief: "carrying the buyer, dates and value"). Directors and BD.
import { NextRequest, NextResponse } from "next/server";
import { bidFor } from "@/lib/bid";
import { resultData, tenderToDeal } from "@/lib/tenderResults";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const r = await tenderToDeal(b);
  if ("error" in r) return r.error;
  return NextResponse.json({ ...(await resultData(b)), dealId: r.id, clientMatched: r.clientMatched }, { status: 201 });
}
