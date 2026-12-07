// Replacing TeamTrack, stage 6 (7 Dec 2026): import people from a TeamTrack freelancer export (CSV).
// POST { csv, apply: false } is the dry run and match report; { csv, apply: true } does it. Crew area
// (the proxy) and only people who can change crew. The file isn't kept.
import { NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { readTeamtrack } from "@/lib/teamtrackImportCore";
import { planImport, applyImport, summary } from "@/lib/teamtrackImport";

export const dynamic = "force-dynamic";
const MAX = 2 * 1024 * 1024;

export async function POST(req: Request) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "You can't change crew" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.csv !== "string" || !b.csv.trim()) return NextResponse.json({ error: "Choose the TeamTrack export file" }, { status: 400 });
  if (b.csv.length > MAX) return NextResponse.json({ error: "That file is too big for a TeamTrack export (2 MB at most)" }, { status: 400 });
  const read = readTeamtrack(b.csv);
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  const plan = await planImport(read.rows);
  if (b.apply !== true) return NextResponse.json({ dryRun: true, summary: summary(plan, read.skipped), rows: plan, skipped: read.skipped });
  const done = await applyImport(plan);
  return NextResponse.json({ dryRun: false, ...done, summary: summary(await planImport(read.rows), read.skipped) });
}
