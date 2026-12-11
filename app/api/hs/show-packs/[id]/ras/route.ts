// Group H&S stage 7: add a risk assessment to a show's pack, in a phase: copied from the library (then
// changed for the show) or a show-specific one (heels, choreography, effects, quick changes…).
// 11 Dec: several ticked library RAs at once ({ items: [{ libraryId, phase }] }).
import { NextResponse } from "next/server";
import { copyFromLibrary, newShowRa } from "@/lib/hsShow";
import { isPhase, type PhaseKey } from "@/lib/hsShowCore";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  if (Array.isArray(b.items)) {
    const items = (b.items as { libraryId?: unknown; phase?: unknown }[]).slice(0, 60).filter(i => isPhase(i?.phase) && Number(i?.libraryId) > 0);
    if (!items.length) return NextResponse.json({ error: "Tick at least one risk assessment" }, { status: 400 });
    const ids: number[] = [];
    for (const i of items) { const ra = await copyFromLibrary(r.pack, i.phase as PhaseKey, Number(i.libraryId), r.me.userId); if (ra) ids.push(ra.id); }
    if (!ids.length) return NextResponse.json({ error: "Pick risk assessments from the library" }, { status: 400 });
    return NextResponse.json({ ids, added: ids.length }, { status: 201 });
  }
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
