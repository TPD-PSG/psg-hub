// Assets stage 6 (15 Dec 2026): give someone a seat on a tool { userId | personName }.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { addSeat, softwareList } from "@/lib/software";
import { softwareError } from "@/lib/softwareRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  try {
    const s = Number.isInteger(id) ? await addSeat(id, (await req.json().catch(() => ({}))) as Record<string, unknown>) : null;
    if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) { return softwareError(e); }
  return NextResponse.json(await softwareList(v), { status: 201 });
}
