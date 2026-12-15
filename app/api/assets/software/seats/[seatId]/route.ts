// Assets stage 6 (15 Dec 2026): take a seat off (kept as history with the date it was removed).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { removeSeat, softwareList } from "@/lib/software";

export const dynamic = "force-dynamic";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ seatId: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).seatId);
  if (!Number.isInteger(id) || !(await removeSeat(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await softwareList(v));
}
