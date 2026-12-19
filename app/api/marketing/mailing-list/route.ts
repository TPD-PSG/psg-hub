// Marketing › Mailing list (19 Dec 2026): the whole PSG list in one place. GET ?section=all|psg|apps|<brandId>
// &status=subscribed|waiting|unsubscribed|all&source=&q=: the numbers, the brands and the matching people (500 at most
// on the page). &format=csv: every matching person as a spreadsheet. Only the brands this person may see.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser } from "@/lib/marketing";
import { brandIdsOf, CONSENT_SOURCES } from "@/lib/marketingEmailCore";
import { listCsv, listFilter, listSummary, matches, stateOf } from "@/lib/mailingListCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const sp = req.nextUrl.searchParams;
  const f = listFilter(sp);
  const brands = await prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, isApp: true } });
  const seen = new Set(brands.map(b => b.id));
  const all = (await prisma.marketingContact.findMany({
    where: { email: { not: { startsWith: "erased:" } } }, orderBy: { createdAt: "desc" },
    select: { id: true, email: true, name: true, organisation: true, brandIds: true, consentSource: true, consentNote: true, consentAt: true, confirmedAt: true, unsubscribedAt: true, createdAt: true },
  })).filter(c => m.limit === null || brandIdsOf(c.brandIds).some(id => seen.has(id)));
  const rows = all.filter(c => matches(c, f, brands));
  if (sp.get("format") === "csv") {
    await prisma.marketingAudit.create({ data: { action: "downloaded", userId: m.userId, brandName: "PSG mailing list", channel: "email", title: `${rows.length} people` } }).catch(() => {});
    return new NextResponse(listCsv(rows, brands), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="psg-mailing-list-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
  }
  return NextResponse.json({
    summary: listSummary(all, brands),
    brands,
    sources: CONSENT_SOURCES,
    total: rows.length,
    contacts: rows.slice(0, 500).map(c => ({ ...c, brandIds: brandIdsOf(c.brandIds).filter(id => seen.has(id)), state: stateOf(c) })),
  });
}
