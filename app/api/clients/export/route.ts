// The client list as a spreadsheet (CSV), 13 Dec 2026. PSG staff; the money columns (owed, overdue, sales,
// credit limit) only for people with Finance. ?archived=1 includes archived clients.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientStaff } from "@/lib/clientAccess";
import { clientSummaries } from "@/lib/clientSummary";
import { isOpen } from "@/lib/bdPipeline";
import { toCsv } from "@/lib/csv";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : "");

export async function GET(req: Request) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const archived = new URL(req.url).searchParams.get("archived") === "1";
  const [clients, sum] = await Promise.all([
    prisma.client.findMany({
      where: archived ? {} : { archivedAt: null }, orderBy: { name: "asc" }, take: 20000,
      include: { targetOwner: { select: { name: true } }, opportunities: { select: { stage: true } }, contacts: { where: { billing: true }, select: { name: true, email: true }, orderBy: { id: "asc" } } },
    }),
    clientSummaries(a.finance),
  ]);
  const fig = new Map(sum.rows.map(r => [r.id, r]));
  const header = [
    "Name", "Type", "Billing name", "Billing email", "Billing contact", "Billing contact email", "Address", "Billing address", "Company number", "Sage code",
    "Payment terms (days)", "Target account", "Account owner", "Open deals", "Latest work", "Latest work date", "Next work", "Next work date", "Missing", "Over credit limit", "Archived",
    ...(a.finance ? ["Credit limit", "Owes", "Overdue", "Sales this year (net)", "Sales last year (net)"] : []),
  ];
  const rows = clients.map(c => {
    const f = fig.get(c.id);
    return [
      c.name, c.type, c.billingName, c.billingEmail, c.contacts.map(x => x.name).join(", "), c.contacts.map(x => x.email).filter(Boolean).join(", "), c.address, c.billingAddress, c.companyNumber, c.accountRef,
      c.paymentTermsDays, c.targetAccount ? "Yes" : "", c.targetOwner?.name, c.opportunities.filter(o => isOpen(o.stage)).length,
      f?.last?.name, day(f?.last?.date), f?.next?.name, day(f?.next?.date), f?.missing.join(", "), f?.overLimit ? "Yes" : "", c.archivedAt ? "Yes" : "",
      ...(a.finance ? [c.creditLimit, f?.owed ?? 0, f?.overdue ?? 0, f?.salesThisYear ?? 0, f?.salesLastYear ?? 0] : []),
    ];
  });
  return new NextResponse(toCsv(header, rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="Clients ${londonToday()}.csv"`, "Cache-Control": "no-store" },
  });
}
