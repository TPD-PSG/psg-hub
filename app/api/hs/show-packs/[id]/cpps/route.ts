// Group H&S stage 7: a Construction Phase Plan for one of the show's venues, from the template or copied
// from another venue's plan.
import { NextResponse } from "next/server";
import { createCpp } from "@/lib/hsCpp";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  const tourStopId = b.tourStopId == null || b.tourStopId === "" ? null : Number(b.tourStopId) || 0;
  const copyFromId = b.copyFromId == null || b.copyFromId === "" ? null : Number(b.copyFromId) || 0;
  const res = await createCpp(r.pack, tourStopId, r.me.userId, copyFromId);
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ id: res.id }, { status: 201 });
}
