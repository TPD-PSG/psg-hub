// Import from Flex (8 Dec 2026): bring a workshop's materials in from Flex's inventory export (CSV).
// POST { csv, apply: false } is the dry run; { csv, apply: true } does it. Workshop managers and admins
// only. The file isn't kept, and importing the same file again changes nothing.
import { NextResponse } from "next/server";
import { staffInSpace } from "@/lib/spaceAccess";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { readFlex, flexSummary } from "@/lib/flexStockImportCore";
import { planFor, applyFlex } from "@/lib/flexStockImport";

export const dynamic = "force-dynamic";
const MAX = 5 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInSpace((await params).slug);
  if ("error" in s) return s.error;
  if (!(await isWorkshopManager(s.user.userId, s.user.role, s.space.id))) return NextResponse.json({ error: "Only workshop managers and admins can import stock" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.csv !== "string" || !b.csv.trim()) return NextResponse.json({ error: "Choose the Flex inventory export file" }, { status: 400 });
  if (b.csv.length > MAX) return NextResponse.json({ error: "That file is too big for a Flex export (5 MB at most)" }, { status: 400 });
  const read = readFlex(b.csv);
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  const plan = await planFor(s.space.id, read.rows);
  if (b.apply !== true) return NextResponse.json({ dryRun: true, summary: flexSummary(plan, read.skipped), rows: plan, skipped: read.skipped });
  const done = await applyFlex(s.space.id, plan, s.user.userId);
  return NextResponse.json({ dryRun: false, ...done, summary: flexSummary(await planFor(s.space.id, read.rows), read.skipped) });
}
