// Group H&S stage 7: add a risk assessment to a show's pack, in a phase: copied from the library (then
// changed for the show) or a show-specific one (heels, choreography, effects, quick changes…).
import { NextResponse } from "next/server";
import { copyFromLibrary, newShowRa } from "@/lib/hsShow";
import { isPhase } from "@/lib/hsShowCore";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  if (!isPhase(b.phase)) return NextResponse.json({ error: "Pick the phase" }, { status: 400 });
  if (b.libraryId != null) {
    const ra = await copyFromLibrary(r.pack, b.phase, Number(b.libraryId) || 0, r.me.userId);
    if (!ra) return NextResponse.json({ error: "Pick a risk assessment from the library" }, { status: 400 });
    return NextResponse.json({ id: ra.id, ref: ra.ref }, { status: 201 });
  }
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 160) : "";
  if (!title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const ra = await newShowRa(r.pack, b.phase, title, r.me.userId);
  return NextResponse.json({ id: ra.id, ref: ra.ref }, { status: 201 });
}
