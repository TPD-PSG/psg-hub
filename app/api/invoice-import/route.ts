// Emailed invoices (5 Dec 2026): the app's own 15-minute loop calls this
// (scripts/invoice-import.js from start.sh, with x-cron-secret), as can an admin.
// Reads the switched-on invoice mailboxes into the waiting list on Finance. Mailboxes are switched on
// by setting FINANCE_INVOICES_MAILBOX / PROJECT_INVOICES_MAILBOX / WORKSHOP_INVOICES_MAILBOX.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { recordRun } from "@/lib/job-status";
import { importEmailedInvoices, importSummary } from "@/lib/invoiceImport";
import { mailboxesOn } from "@/lib/invoiceInbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const isCron = !!secret && req.headers.get("x-cron-secret") === secret;
  if (!isCron) {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Only an admin can run the invoice import" }, { status: 403 });
  }
  if (!mailboxesOn(process.env).length) return NextResponse.json({ off: true, results: [], deferred: 0 });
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
  }
}
