// CDM appointment letters (13 Dec 2026): PATCH a draft's details or wording; DELETE one not signed by both.
import { NextResponse } from "next/server";
import { deleteLetter, saveLetter } from "@/lib/hsCdm";
import { loadLetter } from "../load";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadLetter((await params).id);
  if (r instanceof NextResponse) return r;
  const out = await saveLetter(r.id, await req.json().catch(() => ({})));
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json(out);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadLetter((await params).id);
  if (r instanceof NextResponse) return r;
  const out = await deleteLetter(r.id);
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json(out);
}
