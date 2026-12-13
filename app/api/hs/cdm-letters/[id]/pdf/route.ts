// CDM appointment letters (13 Dec 2026): what the page needs to make the letter's PDF.
import { NextResponse } from "next/server";
import { letterPdfData } from "@/lib/hsCdm";
import { loadLetter } from "../../load";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadLetter((await params).id);
  if (r instanceof NextResponse) return r;
  const d = await letterPdfData(r.id);
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
