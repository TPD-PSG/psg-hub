// Emailed invoices (5 Dec 2026): the app's own 15-minute loop calls this
// (scripts/invoice-import.js from start.sh, with x-cron-secret), as can Finance with Check now (10 Dec 2026;
// admins and Finance staff who aren't view-only).
// Reads the switched-on invoice mailboxes into the waiting list on Finance. Mailboxes are switched on
// by setting FINANCE_INVOICES_MAILBOX / PROJECT_INVOICES_MAILBOX / WORKSHOP_INVOICES_MAILBOX.
import { sameSecret } from "@/lib/sameSecret";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordRun } from "@/lib/job-status";
import { importEmailedInvoices, importSummary } from "@/lib/invoiceImport";
import { mailboxesOn } from "@/lib/invoiceInbox";
import { requireFinanceEditor } from "@/lib/emailedInvoices";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const isCron = sameSecret(req.headers.get("x-cron-secret"), secret);
  if (!isCron) {
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
  }
  // One at a time: Check now pressed while the 15-minute round is running just waits for that one
  if (running) return NextResponse.json({ busy: true, summary: "Already checking: give it a minute" }, { status: 202 });
  if (!mailboxesOn(process.env).length) return NextResponse.json({ off: true, results: [], deferred: 0 });
  running = true;
  try {
    const results = await importEmailedInvoices();
    const summary = importSummary(results);
    const ok = results.every(r => !r.error);
    await recordRun(prisma, "invoice-import", ok, summary);
    return NextResponse.json({ results, summary, deferred: results.reduce((a, r) => a + r.deferred, 0) }, { status: ok ? 200 : 502 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await recordRun(prisma, "invoice-import", false, `Crashed: ${msg}`);
    return NextResponse.json({ error: msg.slice(0, 200) }, { status: 500 });
  } finally {
    running = false;
  }
}
let running = false;
