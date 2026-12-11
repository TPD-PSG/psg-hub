// Group H&S import (11 Dec 2026): read a RAMS file and send back what's in it, to check on the page before
// anything is saved. An Excel workbook in PSG's layout is read at once. A PDF is read by the AI reader in
// the background: the reply is a read id, and GET ?readId= gives it once it's done. Nothing is saved to
// the register, a show or the library here.
import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { readRaWorkbook } from "@/lib/hsRaXlsx";
import { PDF_MAX_BYTES, PDF_MAX_PAGES, guessPhase, importProblems } from "@/lib/hsRaImportCore";
import { pdfPages, pdfReadFor, pdfReadOn, startPdfRead } from "@/lib/hsRaPdfRead";
import { hsStaff } from "../../../staff";

const XLSX_MAX = 10 * 1024 * 1024;

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Attach the Excel or PDF file" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());

  if (/\.pdf$/i.test(file.name)) {
    if (file.size > PDF_MAX_BYTES || !buf.subarray(0, 5).toString("latin1").startsWith("%PDF")) return NextResponse.json({ error: "Pick a PDF under 20 MB" }, { status: 400 });
    const pages = await pdfPages(buf);
    if (pages === null) return NextResponse.json({ error: "That PDF doesn't open" }, { status: 400 });
    if (pages > PDF_MAX_PAGES) return NextResponse.json({ error: `That PDF has ${pages} pages: split it into files of up to ${PDF_MAX_PAGES} pages` }, { status: 400 });
    if (!pdfReadOn()) return NextResponse.json({ error: "The AI reader isn't set up on this Hub, so PDFs can't be read. Excel workbooks still can." }, { status: 503 });
    const busy = await prisma.hsImportRead.count({ where: { userId: me.userId, status: "reading", createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
    if (busy) return NextResponse.json({ error: "You've a PDF being read already: wait for it to finish" }, { status: 409 });
    const readId = await startPdfRead(me.userId, file.name, buf, after);
    return NextResponse.json({ readId, pages }, { status: 202 });
  }

  if (!/\.xlsx$/i.test(file.name) || file.size > XLSX_MAX) return NextResponse.json({ error: "Pick an Excel (.xlsx) file under 10 MB, or a PDF" }, { status: 400 });
  try {
    const wb = await readRaWorkbook(buf);
    if (!wb.ras.length) return NextResponse.json({ error: "No risk assessments found in PSG's layout in that workbook", skipped: wb.skipped }, { status: 400 });
    return NextResponse.json({ fileName: file.name.slice(0, 150), show: wb.show, venue: wb.venue, skipped: wb.skipped, ras: wb.ras.map(ra => ({ ...ra, phase: guessPhase(ra.title), problems: importProblems(ra) })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't read it" }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const r = await pdfReadFor(Number(new URL(req.url).searchParams.get("readId")) || 0, me.userId);
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(r);
}
