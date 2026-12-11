// Group H&S stage 7: add a method statement to a show's pack (numbered MS 1, MS 2…).
// 11 Dec: or several ticked from the library at once ({ libraryIds }).
import { NextResponse } from "next/server";
import { createMs } from "@/lib/hsShowMs";
import { copyMsFromLibrary } from "@/lib/hsMsLibrary";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  if (Array.isArray(b.libraryIds)) {
    const ids = await copyMsFromLibrary(r.pack.id, (b.libraryIds as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0), r.me.userId);
    if (!ids.length) return NextResponse.json({ error: "Tick at least one method statement" }, { status: 400 });
    return NextResponse.json({ ids, added: ids.length }, { status: 201 });
  }
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 160) : "";
  if (!title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const ms = await createMs(r.pack.id, title, r.me.userId);
  return NextResponse.json({ id: ms.id, number: ms.number }, { status: 201 });
}
