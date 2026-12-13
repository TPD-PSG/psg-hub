// Finance › Projections (14 Dec 2026, Toby: "all"): the group review pack for a quarter — one PDF for the
// whole group: each company's headline figures and review status, the quarter projected against real (from
// each company's quarterly review), cash by company, the group's P&L by month and balance sheet, and each
// review's comments. No pay: the staff plan isn't in it.
import { projectionBrand } from "@/lib/projectionsBrand";
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { buildProjectionPdf, type PdfTable } from "@/lib/projectionsPdf";
import { groupYear } from "@/lib/projectionsGroup";
import { GROUP_LABELS, MONTH_NAMES } from "@/lib/projectionsPL";
import type { ReviewFigures } from "@/lib/projectionsReview";
import { cashAt, lowestAfter, quartersOf, wrap } from "@/lib/projectionsReviewCore";

const p2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const money = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;

export async function groupPackData(ye: string, quarter: number, today = londonToday()) {
  const q = quartersOf(ye).find(x => x.quarter === quarter);
  if (!q) return { error: "Choose a quarter from 1 to 4" };
  if (q.end >= today) return { error: `Quarter ${quarter} hasn't ended yet (it ends on ${day(q.end)})` };
  const g = await groupYear(ye);
  const reviews = await prisma.projectionReview.findMany({
    where: { quarter, projection: { yearEnd: new Date(`${ye}T00:00:00Z`) } },
    select: { id: true, figures: true, summary: true, actions: true, signedAt: true, signedById: true, projection: { select: { entityId: true } } },
  });
  const signers = new Map((await prisma.user.findMany({ where: { id: { in: reviews.map(r => r.signedById).filter((x): x is number => x != null) } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  const companies = g.companies.map(c => {
    const r = reviews.find(x => x.projection.entityId === c.entityId);
    let f: ReviewFigures | null = null;
    if (r) { try { const v = JSON.parse(r.figures); if (v?.quarterTotals) f = v; } catch { /* none */ } }
    const s = g.summary.find(x => x.entityId === c.entityId);
    return {
      entityId: c.entityId, name: c.name, label: c.label,
      status: !r ? "No review yet" : r.signedAt ? `Signed off by ${signers.get(r.signedById ?? 0) ?? "an admin"}, ${day(r.signedAt.toISOString().slice(0, 10))}` : "Draft",
      review: r ? { summary: r.summary, actions: r.actions, figures: f } : null,
      sales: s?.sales ?? 0, profit: s?.net ?? 0, afterTax: s?.afterTax ?? 0,
      cashStart: c.opening, cashQuarter: cashAt(g.dates, c.closing, c.opening, q.end), lowest: lowestAfter(g.dates, c.closing, q.end), cashEnd: s?.cashEnd ?? c.closing.at(-1) ?? c.opening,
    };
  });
  return { yearEnd: ye, quarter: q, g, companies, groupQuarterCash: cashAt(g.dates, g.closing, g.opening, q.end), groupLowest: lowestAfter(g.dates, g.closing, q.end) };
}

export async function groupPackPdf(ye: string, quarter: number, today = londonToday()) {
  const d = await groupPackData(ye, quarter, today);
  if ("error" in d) return { error: String(d.error) };
  const { g, companies: cs, quarter: q } = d;
  const sales = g.pl.sections.find(s => s.key === "sales"), cos = g.pl.sections.find(s => s.key === "cos"), over = g.pl.sections.find(s => s.key === "overheads");
  const months = (label: string, m: number[] | undefined, total: number | undefined, bold = false) => ({ cells: [label, ...(m ?? Array(12).fill(0)), total ?? 0], bold });
  const reviewed = cs.filter(c => c.review?.figures);
  const tables: PdfTable[] = [
    { title: "Each company", note: "Each company's main version for the year; the review status is for this quarter.", head: ["Company", "Version", "Review", "Sales", "Profit before tax", "Profit after tax", "Cash at the year end"], widths: [52, 26, 70, 26, 28, 28, 28], rows: [
      ...cs.map(c => ({ cells: [c.name, c.label, c.status, c.sales, c.profit, c.afterTax, c.cashEnd] })),
      { cells: ["Whole group", "", "", sales?.total ?? 0, g.pl.netTotal, g.pl.afterTax ?? g.pl.netTotal, g.bs.cash.end], bold: true, rule: true },
    ] },
    { title: `Quarter ${q.quarter}: projected against real`, note: reviewed.length < cs.length ? `From each company's quarterly review. ${cs.filter(c => !c.review?.figures).map(c => c.name).join(", ")}: no review figures yet.` : "From each company's quarterly review.",
      head: ["Company", "Net projected", "Net real", "Difference", "Re-forecast cash at the year end", "Lowest point from here"], widths: [52, 28, 28, 28, 40, 50], rows: [
        ...reviewed.map(c => { const t = c.review!.figures!.quarterTotals, lo = c.review!.figures!.outlook.lowestAfter;
          return { cells: [c.name, p2(t.projIn - t.projOut), p2(t.actIn - t.actOut), p2(t.actIn - t.actOut - t.projIn + t.projOut), c.review!.figures!.reforecast.after.yearEnd, lo ? `${money(lo.amount)} in w/c ${day(lo.date)}` : "–"] }; }),
        ...(reviewed.length > 1 ? [(() => { const s = reviewed.reduce((a, c) => { const t = c.review!.figures!.quarterTotals; return { p: a.p + t.projIn - t.projOut, r: a.r + t.actIn - t.actOut, y: a.y + c.review!.figures!.reforecast.after.yearEnd }; }, { p: 0, r: 0, y: 0 });
          return { cells: ["Reviewed companies", p2(s.p), p2(s.r), p2(s.r - s.p), p2(s.y), ""], bold: true, rule: true }; })()] : []),
      ] },
    { title: "Cash by company (projection)", note: `Cash at the end of the last week starting on or before ${day(q.end)}; lowest point from the quarter end to the year end.`,
      head: ["Company", "Cash at the start", `Cash at ${day(q.end)}`, "Lowest point from here", "Cash at the year end"], widths: [52, 30, 30, 56, 30], rows: [
        ...cs.map(c => ({ cells: [c.name, c.cashStart, c.cashQuarter, c.lowest ? `${money(c.lowest.amount)} in w/c ${day(c.lowest.date)}` : "–", c.cashEnd] })),
        { cells: ["Whole group", g.opening, d.groupQuarterCash, d.groupLowest ? `${money(d.groupLowest.amount)} in w/c ${day(d.groupLowest.date)}` : "–", g.closing.at(-1) ?? g.opening], bold: true, rule: true },
      ] },
    { title: "The group's P&L by month", note: "Each company's P&L added up; money between the group's companies left out of sales and costs.", head: ["", ...MONTH_NAMES, "Year"], widths: [34, ...Array(12).fill(16), 20], rows: [
      months("Sales", sales?.months, sales?.total), months("Cost of sales", cos?.months.map(x => -x), cos ? -cos.total : 0),
      months("Gross profit", g.pl.gross, g.pl.grossTotal, true), months("Overheads", over?.months.map(x => -x), over ? -over.total : 0),
      months("Profit before tax", g.pl.net, g.pl.netTotal, true),
    ] },
    { title: "The group's balance sheet", note: "Each company's balance sheet added up (not consolidated).", head: ["", "At the start", "At the year end"], widths: [60, 30, 30], width: 130, rows: [
      ...g.bs.rows.filter(r => r.start || r.end).map(r => ({ cells: [GROUP_LABELS[r.group], r.start, r.end] })),
      { cells: ["Cash", g.bs.cash.start, g.bs.cash.end] },
      { cells: ["Net assets", g.bs.net.start, g.bs.net.end], bold: true, rule: true },
    ] },
  ];
  // each company's comments on its own page, in its own look (14 Dec 2026, Toby: "PSG cover, own pages")
  for (const c of cs) tables.push({
    title: `${c.name}: quarter ${q.quarter} review`, note: c.status, head: [""], widths: [1], brand: await projectionBrand(c.entityId), company: c.name,
    rows: c.review ? [
      { cells: ["How the quarter went"], heading: true }, ...wrap(c.review.summary || "(none yet)").map(l => ({ cells: [l] })),
      { cells: ["What we'll do"], heading: true }, ...wrap(c.review.actions || "(none yet)").map(l => ({ cells: [l] })),
    ] : [{ cells: ["No review for this quarter yet."] }],
  });
  const signed = cs.filter(c => c.status.startsWith("Signed")).length;
  const summary: [string, string][] = [
    ["Quarter", `${q.quarter}: ${day(q.start)} to ${day(q.end)}`],
    ["Companies", cs.map(c => c.name).join(", ") || "none yet"],
    ["Reviews", `${reviewed.length} of ${cs.length} with figures; ${signed} signed off`],
    ["Group profit before tax (year)", money(g.pl.netTotal)],
    [`Group cash at ${day(q.end)}`, money(d.groupQuarterCash)],
    ["Lowest point from here", d.groupLowest ? `${money(d.groupLowest.amount)} in w/c ${day(d.groupLowest.date)}` : "–"],
    ...(g.missing.length ? [["No projection for this year", g.missing.join(", ")] as [string, string]] : []),
  ];
  return {
    doc: buildProjectionPdf({
      company: "Whole group", year: `Year to ${day(ye)}`, version: `Quarter ${q.quarter} group pack`, saved: day(today), summary, tables,
      brand: await projectionBrand(null),
      title: `quarter ${q.quarter} group pack`, kind: "Group review pack, made",
      contents: "Contents: each company · the quarter projected against real · cash by company · the group's P&L by month · the group's balance sheet · then each company's review comments, in its own look.",
    }),
    file: `Group Q${q.quarter} pack ${ye}`,
  };
}
