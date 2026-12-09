// Phone apps stage 6 (9 Dec 2026): a show's H&S read-and-sign and toolbox talks. POST { docId? } reminds the
// crew who haven't signed (one document, or all).
import { NextRequest, NextResponse } from "next/server";
import { showViewer, showHs, remindToSign } from "@/lib/staffShows";

export const dynamic = "force-dynamic";

const out = (r: object) => ("error" in r && "status" in r ? NextResponse.json({ error: r.error }, { status: r.status as number }) : NextResponse.json(r));
async function who() {
  const v = await showViewer();
  if (!v) return { no: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!v.productions) return { no: NextResponse.json({ error: "Your login doesn't have the Productions area" }, { status: 403 }) };
  return { v };
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who();
  if (w.no) return w.no;
  return out(await showHs(w.v, Number((await params).id)));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who();
  if (w.no) return w.no;
  const b = (await req.json().catch(() => ({}))) as { docId?: unknown };
  const docId = b.docId != null && Number.isInteger(Number(b.docId)) ? Number(b.docId) : null;
  return out(await remindToSign(w.v, Number((await params).id), docId));
}
