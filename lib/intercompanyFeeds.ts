// Inter-company charges, stage 3 (11 Dec 2026): bills and ad spend onto the open month.
// - PSG's supplier bills filed in the Hub, matched to bill and marketing-tool rules by supplier, go onto
//   this UK month's draft as they're filed (checked whenever the month is opened, and by the daily job).
// - A CSV of bills exported from Sage, for bills that only went into Sage, uploaded onto a draft month.
// - A brand's ad spend for last month (Marketing), for ads rules, onto this month.
// Each bill goes on once, ever; one taken off a month is kept there, excluded, so it isn't added again.
import { prisma } from "@/lib/prisma";
import { parseCsv } from "@/lib/teamtrackImportCore";
import { EDITABLE, billMatches, calcLine, prevMonth, readDay, readSageBills, ukMonth, type Partner } from "@/lib/intercompanyCore";
import { icSettings } from "@/lib/intercompany";
import { changed, logEvent } from "@/lib/intercompanyEvents";

const r2 = (n: number) => Math.round(n * 100) / 100;
const monthStart = (m: string) => new Date(`${m}-01T00:00:00Z`);
const lineFields = (r: { id: number; kind: string; name: string; from: string; percent: number | null; vatRate: number; salesNominal: string | null; purchaseNominal: string | null }, base: number) => ({
  ruleId: r.id, kind: r.kind, from: r.from, name: r.name, ...calcLine(base, r.kind === "ads" ? null : r.percent, r.vatRate), vatRate: r.vatRate,
  salesNominal: r.salesNominal, purchaseNominal: r.purchaseNominal,
});

/** Adds new matching bills and last month's ad spend to the month, if it's this UK month's draft. */
export async function syncFeeds(month: string, now: Date = new Date(), partner: Partner = "TWS") {
  if (month !== ukMonth(now)) return { added: 0 };
  const m = await prisma.icMonth.findUnique({ where: { month_partner: { month, partner } } });
  if (!m || !EDITABLE.has(m.status)) return { added: 0 };
  const rules = await prisma.icRule.findMany({ where: { archived: false, partner, kind: { in: ["bill", "mkt_tool", "ads"] } }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  let added = 0;

  // ── Bills filed in the Hub: PSG's (or with no company, if that's set), from the start of last month on
  const billRules = rules.filter(r => r.kind !== "ads");
  if (billRules.length) {
    const s = await icSettings();
    const entityFilter = s.psgEntityId == null ? { entityId: null } : s.noCompanyIsPsg ? { OR: [{ entityId: s.psgEntityId }, { entityId: null }] } : { entityId: s.psgEntityId };
    const since = monthStart(prevMonth(month));
    const used = new Set((await prisma.icLine.findMany({ where: { source: "invoice" }, select: { sourceId: true } })).map(l => l.sourceId));
    const bills = await prisma.companyInvoice.findMany({
      where: { type: "purchase", voidedAt: null, status: { not: "void" }, ...entityFilter, OR: [{ issueDate: { gte: since } }, { issueDate: null, createdAt: { gte: since } }] },
      select: { id: true, kind: true, party: true, reference: true, netAmount: true, issueDate: true, createdAt: true, supplierId: true, supplier: { select: { name: true, accountRef: true } } },
      orderBy: { id: "asc" },
    });
    for (const b of bills) {
      if (used.has(b.id)) continue;
      const rule = billRules.find(r => billMatches(r, { supplierId: b.supplierId, name: b.supplier?.name ?? b.party, account: b.supplier?.accountRef }));
      if (!rule || rule.from !== "PSG") continue;
      const base = r2(b.kind === "credit" ? -Math.abs(b.netAmount) : b.netAmount);
      try {
        await prisma.icLine.create({
          data: {
            monthId: m.id, ...lineFields(rule, base), detail: [b.supplier?.name ?? b.party, b.reference].filter(Boolean).join(" · "),
            source: "invoice", sourceKey: `invoice:${b.id}`, sourceId: b.id, sourceRef: b.reference, sourceDate: b.issueDate ?? b.createdAt, createdBy: null,
          },
        });
        added++;
      } catch (e) { if (!(e instanceof Error && e.message.includes("Unique constraint"))) throw e; }
    }
  }

  // ── Ad spend: last month's whole spend for the brand, kept up to date while the month is a draft
  const spentIn = prevMonth(month);
  for (const r of rules.filter(r => r.kind === "ads" && r.brandId != null)) {
    const days = { gte: spentIn + "-01", lt: month + "-01" };
    let spend = (await prisma.marketingAdSpend.aggregate({ where: { brandId: r.brandId!, day: days }, _sum: { cost: true } }))._sum.cost ?? 0;
    // no whole-account figures: what the Hub's own ads spent
    if (!spend) spend = (await prisma.marketingAdDay.aggregate({ where: { ad: { brandId: r.brandId! }, day: days }, _sum: { cost: true } }))._sum.cost ?? 0;
    spend = r2(spend);
    const sourceKey = `ads:${r.id}:${spentIn}`;
    const had = await prisma.icLine.findUnique({ where: { monthId_sourceKey: { monthId: m.id, sourceKey } } });
    const brand = await prisma.marketingBrand.findUnique({ where: { id: r.brandId! }, select: { name: true } });
    const fields = { ...lineFields(r, spend), detail: `${brand?.name ?? "Brand"} ad spend, ${new Date(spentIn + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}` };
    if (!had) {
      if (spend <= 0) continue;
      await prisma.icLine.create({ data: { monthId: m.id, ...fields, source: "ads", sourceKey, sourceId: r.brandId, sourceDate: monthStart(spentIn), createdBy: null } });
      added++;
    } else if (!had.excluded && had.base !== spend) {
      await prisma.icLine.update({ where: { id: had.id }, data: fields });
      await changed(m.id, `${r.name} updated from Marketing`, null);
    }
  }
  if (added) {
    await logEvent(m.id, `${added} bill${added === 1 ? "" : "s"} or ad spend added by the Hub`);
    await changed(m.id, "new bills or ad spend came in", null);
  }
  return { added };
}

/** A CSV of bills exported from Sage onto a draft month: rows matched to bill rules by supplier name or
 *  Sage account code. Says what went on, what was there already and what matched no rule. */
export async function uploadSage(month: string, text: string, by: string, partner: Partner = "TWS") {
  const m = await prisma.icMonth.findUnique({ where: { month_partner: { month, partner } } });
  if (!m) return { error: "That month hasn't been drafted", status: 404 };
  if (!EDITABLE.has(m.status)) return { error: "This month is approved, so it can't change", status: 409 };
  const read = readSageBills(parseCsv(text));
  if ("error" in read) return { error: read.error, status: 400 };
  const rules = (await prisma.icRule.findMany({ where: { archived: false, partner, kind: { in: ["bill", "mkt_tool"] }, from: "PSG" }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }));
  const sups = await prisma.supplier.findMany({ where: { id: { in: rules.map(r => r.supplierId).filter((x): x is number => x != null) } }, select: { id: true, name: true, accountRef: true } });
  // a Sage row is the rule's supplier when its account code or name is that supplier's
  const supplierOf = (b: { account: string | null; name: string | null }) => sups.find(s => (b.account && s.accountRef && s.accountRef.toUpperCase() === b.account.toUpperCase()) || (b.name && s.name.toLowerCase() === b.name.toLowerCase()))?.id ?? null;
  const seen = await prisma.icLine.findMany({ where: { source: { in: ["sage", "invoice"] } }, select: { sourceKey: true, sourceRef: true, detail: true } });
  const keys = new Set(seen.map(s => s.sourceKey));
  const refs = new Set(seen.filter(s => s.sourceRef).map(s => s.sourceRef!.toLowerCase()));
  const out = { added: 0, already: 0, unmatched: [] as { line: number; supplier: string; reference: string | null; net: number }[], skipped: read.skipped };
  for (const b of read.bills) {
    const rule = rules.find(r => billMatches(r, { supplierId: supplierOf(b), name: b.name, account: b.account }));
    if (!rule) { out.unmatched.push({ line: b.line, supplier: b.name ?? b.account ?? "?", reference: b.reference, net: b.net }); continue; }
    const sourceKey = `sage:${(b.account ?? b.name ?? "").toUpperCase()}:${b.reference ?? ""}:${b.net}:${b.date ?? ""}`;
    // on a month already, from an upload or filed in the Hub with the same reference
    if (keys.has(sourceKey) || (b.reference && refs.has(b.reference.toLowerCase()))) { out.already++; continue; }
    await prisma.icLine.create({
      data: {
        monthId: m.id, ...lineFields(rule, b.net), detail: [b.name ?? b.account, b.reference, b.details].filter(Boolean).join(" · ").slice(0, 200),
        source: "sage", sourceKey, sourceRef: b.reference, sourceDate: readDay(b.date), createdBy: by,
      },
    });
    keys.add(sourceKey);
    if (b.reference) refs.add(b.reference.toLowerCase());
    out.added++;
  }
  if (out.added) {
    await logEvent(m.id, `${out.added} bill${out.added === 1 ? "" : "s"} added from a Sage upload`, { name: by });
    await changed(m.id, "bills added from Sage", by);
  }
  return out;
}
