// CDM appointment letters (13 Dec 2026): { action: "send", message? } emails the signing link;
// "take_back" makes it a draft again (the link stops working); "countersign", signature: a director signs
// for PSG once the other party has, and the signed copy is emailed to them.
import { NextResponse } from "next/server";
import { countersign, sendLetter, takeBack } from "@/lib/hsCdm";
import { loadLetter } from "../../load";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadLetter((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  const out = b.action === "send" ? await sendLetter(r.id, r.me, typeof b.message === "string" ? b.message.slice(0, 4000) : null)
    : b.action === "take_back" ? await takeBack(r.id)
    : b.action === "countersign" ? await countersign(r.id, r.me, b.signature)
    : { error: "Unknown action", status: 400 };
  if ("error" in out) return NextResponse.json(out, { status: out.status });
  return NextResponse.json(out);
}
