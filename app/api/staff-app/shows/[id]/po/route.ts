// Phone apps stage 6 (9 Dec 2026): raise a PO against one of a show's budget lines. It goes to Finance to approve.
import { NextRequest, NextResponse } from "next/server";
import { showViewer, raisePo } from "@/lib/staffShows";

export const dynamic = "force-dynamic";

const out = (r: object) => ("error" in r && "status" in r ? NextResponse.json({ error: r.error }, { status: r.status as number }) : NextResponse.json(r));
async function who() {
  const v = await showViewer();
  if (!v) return { no: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!v.productions) return { no: NextResponse.json({ error: "Your login doesn't have the Productions area" }, { status: 403 }) };
  return { v };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who();
  if (w.no) return w.no;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const r = await raisePo(w.v, Number((await params).id), b);
  return "error" in r ? out(r) : NextResponse.json(r, { status: 201 });
}
