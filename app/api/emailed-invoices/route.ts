// Emailed invoices (5 Dec 2026): the waiting list (?status=waiting, the default) or the last 200
// filed or set aside (?status=done), with how many wait in each mailbox. Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { INVOICE_SELECT, invoiceOut, requireFinanceStaff } from "@/lib/emailedInvoices";
import { MAILBOXES, mailboxesOn } from "@/lib/invoiceInbox";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const done = new URL(req.url).searchParams.get("status") === "done";
  const [rows, counts] = await Promise.all([
    prisma.emailedInvoice.findMany({
      where: done ? { status: { in: ["filed", "set_aside"] } } : { status: "waiting" },
      select: INVOICE_SELECT,
      orderBy: done ? { doneAt: "desc" } : { receivedAt: "asc" },
      take: done ? 200 : 500,
    }),
    prisma.emailedInvoice.groupBy({ by: ["mailbox"], where: { status: "waiting" }, _count: { _all: true } }),
  ]);
  const on = new Set(mailboxesOn(process.env).map(m => m.key));
  return NextResponse.json({
    invoices: rows.map(invoiceOut),
    lastCheck: await lastCheck(),
    mailboxes: MAILBOXES.map(m => ({ key: m.key, label: m.label, on: on.has(m.key), waiting: counts.find(c => c.mailbox === m.key)?._count._all ?? 0 })),
  });
}

// When the mailboxes were last read (10 Dec 2026), for "Last checked" beside Check now
async function lastCheck() {
  const row = await prisma.setting.findUnique({ where: { key: "job:invoice-import" } });
  try { const v = row ? JSON.parse(row.value) : null; return v?.at ? { at: v.at as string, ok: !!v.ok, summary: (v.summary as string | null) ?? null } : null; } catch { return null; }
}
