// Group H&S import (11 Dec 2026): read an Excel RAMS workbook and send back what's in it, to check on the
// page before anything is saved. Nothing is stored here.
import { NextResponse } from "next/server";
import { readRaWorkbook } from "@/lib/hsRaXlsx";
import { guessPhase, importProblems } from "@/lib/hsRaImportCore";
import { hsStaff } from "../../../staff";

const MAX = 10 * 1024 * 1024;

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Attach the Excel file" }, { status: 400 });
  if (!/\.xlsx$/i.test(file.name) || file.size > MAX) return NextResponse.json({ error: "Pick an Excel (.xlsx) file under 10 MB" }, { status: 400 });
  try {
    const wb = await readRaWorkbook(Buffer.from(await file.arrayBuffer()));
    if (!wb.ras.length) return NextResponse.json({ error: "No risk assessments found in PSG's layout in that workbook", skipped: wb.skipped }, { status: 400 });
    return NextResponse.json({ fileName: file.name.slice(0, 150), show: wb.show, venue: wb.venue, skipped: wb.skipped, ras: wb.ras.map(ra => ({ ...ra, phase: guessPhase(ra.title), problems: importProblems(ra) })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't read it" }, { status: 400 });
  }
}
