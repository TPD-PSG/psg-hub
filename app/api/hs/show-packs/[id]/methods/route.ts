// Group H&S stage 7: add a method statement to a show's pack (numbered MS 1, MS 2…).
import { NextResponse } from "next/server";
import { createMs } from "@/lib/hsShowMs";
import { loadPack } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 160) : "";
  if (!title) return NextResponse.json({ error: "What's the activity?" }, { status: 400 });
  const ms = await createMs(r.pack.id, title, r.me.userId);
  return NextResponse.json({ id: ms.id, number: ms.number }, { status: 201 });
}
