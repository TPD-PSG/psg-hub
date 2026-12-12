// The background run for venue documents from OneDrive (scripts/venue-onedrive.js, every 30 minutes): reads the
// venue library's folders once a day and copies changed files for linked venues. Cron secret only; does
// nothing until the Hub's Microsoft 365 app is set up.
import { sameSecret } from "@/lib/sameSecret";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordRun } from "@/lib/job-status";
import { oneDriveConfigured, runSync } from "@/lib/venueOneDrive";
import { readPending } from "@/lib/venueDocRead";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!sameSecret(req.headers.get("x-cron-secret"), secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!oneDriveConfigured()) return NextResponse.json({ off: true });
  try {
    const r = await runSync();
    // Then AI reads new and changed files into the venues' cells (needs the Anthropic key)
    const a = await readPending();
    await recordRun(prisma, "venue-onedrive", true, `${r.synced} venues synced${r.failed ? `, ${r.failed} failed` : ""}${r.indexed != null ? `, ${r.indexed} folders read` : ""}${a.read || a.failed ? `; ${a.read} files read by AI${a.failed ? `, ${a.failed} couldn't be` : ""}` : ""}`);
    return NextResponse.json({ ...r, read: a.read, readFailed: a.failed, waiting: r.waiting + a.waiting });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await recordRun(prisma, "venue-onedrive", false, msg);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
