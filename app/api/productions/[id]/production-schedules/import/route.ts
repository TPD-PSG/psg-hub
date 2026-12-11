// Importing a production schedule spreadsheet (11 Dec 2026) as a new schedule on the show: its
// roles become the crew columns, each day tab a day. Form fields: file (.xlsx), name (optional).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { readScheduleWorkbook } from "@/lib/scheduleImport";
import { STANDARD_NOTES } from "@/lib/scheduleGrid";
import { SCHEDULE_INCLUDE, shapeSchedule } from "@/lib/productionSchedules";

const MAX_BYTES = 10_000_000;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "callsheets");
  if ("error" in access) return access.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "Choose an Excel file to import" }, { status: 400 });
  if (!/\.xlsx$/i.test(file.name)) return NextResponse.json({ error: "Send an Excel (.xlsx) file. Older .xls files need saving as .xlsx first." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "That file is too big (10 MB at most)" }, { status: 413 });

  let read;
  try { read = await readScheduleWorkbook(Buffer.from(await file.arrayBuffer())); }
  catch { return NextResponse.json({ error: "That Excel file couldn't be opened" }, { status: 400 }); }
  if (!read.days.length) {
    return NextResponse.json({ error: `No schedule days found. Each day needs a tab with "Action" heading the column of what's happening, and the date under the headings.${read.skipped.length ? ` Skipped: ${read.skipped.join("; ")}` : ""}` }, { status: 400 });
  }
  const typed = typeof form?.get("name") === "string" ? String(form.get("name")).trim().slice(0, 120) : "";
  const name = typed || read.venue || file.name.replace(/\.xlsx$/i, "").slice(0, 120);
  const s = await prisma.productionSchedule.create({
    data: {
      productionId: Number(id), name, venue: read.venue, managerName: read.managerName,
      version: read.version && read.version > 0 && read.version < 1000 ? read.version : 1,
      headerNotes: read.headerNotes ?? STANDARD_NOTES,
      columns: JSON.stringify(read.columns),
      days: { create: read.days.map(d => ({ date: new Date(`${d.date}T00:00:00Z`), noCalls: d.noCalls, label: d.label, rows: JSON.stringify(d.rows), extra: d.extra })) },
    },
    include: SCHEDULE_INCLUDE,
  });
  return NextResponse.json({ schedule: shapeSchedule(s), days: read.days.length, rows: read.days.reduce((n, d) => n + d.rows.length, 0), skipped: read.skipped }, { status: 201 });
}
