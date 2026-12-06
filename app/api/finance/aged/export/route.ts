// Aged debtors or creditors as a spreadsheet (6 Dec 2026): one line per client or supplier, or with
// ?detail=1 one line per invoice. Finance only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { aged, entityParam } from "@/lib/aged";
import { AGED_CSV_HEADER, agedCsvRows, agedTotals } from "@/lib/agedCore";
import { BUCKETS, bucketOf, daysOver } from "@/lib/moneyOwed";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const side = req.nextUrl.searchParams.get("side") === "creditors" ? "creditors" : "debtors";
  const detail = req.nextUrl.searchParams.get("detail") === "1";
  const today = new Date();
  const { items, parties } = await aged(side, entityParam(req), today);
  const day = today.toISOString().slice(0, 10);
  let csv: string;
  if (detail) {
    const byKey = new Map(parties.map(p => [p.key, p]));
    const rows = items
      .filter(i => byKey.has(i.partyKey))
      .sort((a, b) => a.party.localeCompare(b.party) || (a.due?.getTime() ?? 0) - (b.due?.getTime() ?? 0))
      .map(i => {
        const d = daysOver(i.due, today);
        return [byKey.get(i.partyKey)!.accountRef ?? "", i.party, i.reference ?? "", i.description, i.issueDate, i.due, d > 0 ? d : 0, BUCKETS.find(b => b.key === bucketOf(d))!.label, i.left];
      });
    csv = toCsv(["Account ref", "Name", side === "debtors" ? "Invoice no" : "Their invoice no", "Details", "Date", "Due", "Days over", "Age", "Left to pay"], rows);
  } else {
    const t = agedTotals(parties);
    csv = toCsv(AGED_CSV_HEADER, [...agedCsvRows(parties), ["", "Total", ...BUCKETS.map(b => t[b.key]), t.all]]);
  }
  const name = `Aged ${side} ${detail ? "by invoice " : ""}${day}.csv`;
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
