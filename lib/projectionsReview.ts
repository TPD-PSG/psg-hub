// Finance › Projections quarterly reviews (13 Dec 2026): working out a review's figures, the draft made when a
// quarter ends (from the daily job), and the review pack as a PDF. Sums: lib/projectionsReviewCore.ts.
import { projectionBrand } from "@/lib/projectionsBrand";
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { projectionsLevel } from "@/lib/permissions";
import { londonToday } from "@/lib/today";
import { actualsFor } from "@/lib/projectionsActuals";
import { sideOf } from "@/lib/projectionsExtras";
import { MAIN_SELECT, pickMain, projectionCompanies } from "@/lib/projectionsData";
import { buildProjectionPdf, type PdfTable } from "@/lib/projectionsPdf";
import { rollPlan, rolled } from "@/lib/projectionsRollIn";
import { dayAfter, endedRecently, quarterOnly, quartersOf, wrap } from "@/lib/projectionsReviewCore";
import { gridOf, loadVersion, type LoadedVersion } from "@/lib/projectionsVersion";

const p2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A quarter's figures against a version: the quarter and the year so far (real against projected), by Sage
 *  code, the re-forecast with the real figures rolled in to the quarter end, and the cash outlook. */
export async function reviewFigures(v: LoadedVersion, quarter: number, today = londonToday()) {
  const ye = v.projection.yearEnd.toISOString().slice(0, 10);
  const q = quartersOf(ye).find(x => x.quarter === quarter)!;
  const prevEnd = quarter === 1 ? null : quartersOf(ye)[quarter - 2].end;
  const to = dayAfter(q.end) < today ? dayAfter(q.end) : today;
  const grid = gridOf(v);
  const [atEnd, atStart, now] = await Promise.all([
    actualsFor(v, grid, to),
    prevEnd ? actualsFor(v, grid, dayAfter(prevEnd)) : Promise.resolve({ weeks: 0, totals: { projIn: 0, projOut: 0, actIn: 0, actOut: 0 }, rows: [] }),
    actualsFor(v, grid, today),
  ]);
  const qq = quarterOnly(atEnd, atStart);
  const plan = await rollPlan(v, to);
  const re = rolled(v, plan);
  const [before, after] = await Promise.all([sideOf(v), sideOf(re)]);
  const reGrid = gridOf(re);
  let low = { week: -1, amount: Infinity };
  reGrid.closing.forEach((c, i) => { if (i >= plan.weeks && c < low.amount) low = { week: i, amount: c }; });
  return {
    quarter, start: q.start, end: q.end, versionId: v.id, version: v.label,
    weeks: { from: atStart.weeks, to: atEnd.weeks, fromDate: grid.dates[atStart.weeks] ?? null, toDate: atEnd.weeks ? grid.dates[atEnd.weeks - 1] ?? null : null },
    quarterTotals: qq.totals, yearTotals: atEnd.totals, rows: qq.rows,
    unmatched: (atEnd as { unmatched?: { in: number; out: number } }).unmatched ?? { in: 0, out: 0 },
    reforecast: {
      through: plan.through,
      before: { yearEnd: before.summary.yearEnd, lowest: before.summary.lowest, profit: before.summary.profit, afterTax: before.summary.afterTax },
      after: { yearEnd: after.summary.yearEnd, lowest: after.summary.lowest, profit: after.summary.profit, afterTax: after.summary.afterTax },
    },
    outlook: {
      lowestAfter: low.week >= 0 ? { amount: p2(low.amount), date: reGrid.dates[low.week] } : null,
      bank: now.cash ? { amount: now.bank?.amount ?? null, asOf: now.bank?.asOf ?? null, lowest: now.cash.lowest ?? null } : null,
      warnBelow: v.warnBelow,
    },
  };
}
export type ReviewFigures = Awaited<ReturnType<typeof reviewFigures>>;

/** Drafts for quarters that ended in the last 45 days, for each company's main version (from the daily job),
 *  and a note to everyone who can open Projections. Never twice for a quarter. */
export async function draftReviews(now = new Date(), opts: { projectionIds?: number[]; notify?: boolean } = {}) {
  const today = londonToday(now);
  const made: { company: string; quarter: number; yearEnd: string }[] = [];
  const companies = new Map((await projectionCompanies()).map(c => [c.id, c.label]));
  const ps = await prisma.projection.findMany({ where: opts.projectionIds ? { id: { in: opts.projectionIds } } : undefined, select: { id: true, entityId: true, yearEnd: true, reviews: { select: { quarter: true } }, ...MAIN_SELECT } });
  for (const p of ps) {
    if (!companies.has(p.entityId)) continue;
    const ye = p.yearEnd.toISOString().slice(0, 10);
    const top = pickMain(p);
    if (!top) continue;
    for (const q of endedRecently(ye, today)) {
      if (p.reviews.some(r => r.quarter === q.quarter)) continue;
      const v = await loadVersion(top.id);
      if (!v) continue;
      const figures = await reviewFigures(v, q.quarter, today);
      await prisma.projectionReview.create({ data: { projectionId: p.id, quarter: q.quarter, quarterEnd: new Date(`${q.end}T00:00:00Z`), versionId: v.id, figures: JSON.stringify(figures), figuresAt: new Date(), remindedAt: new Date() } });
      made.push({ company: companies.get(p.entityId)!, quarter: q.quarter, yearEnd: ye });
    }
  }
  if (made.length && opts.notify !== false) {
    const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
    const who = users.filter(u => projectionsLevel(u.role, u.permissions));
    const body = made.map(m => `• ${m.company}: quarter ${m.quarter} of the year to ${day(m.yearEnd)}`).join("\n");
    await deliver(who.map(u => ({ userId: u.id, title: `Projections: ${made.length === 1 ? "a quarterly review is" : `${made.length} quarterly reviews are`} ready to prepare`, body: `${body}\n\nAdd the comments, then an admin signs it off.`, link: "/finance?tab=projections", kind: "projections_review" as const })));
  }
  return made;
}

/** The review pack as a PDF. */
export async function reviewPdf(r: { quarter: number; summary: string; actions: string; notes: string; signedAt: Date | null; signedBy: string | null; figuresAt: Date | null }, f: ReviewFigures, company: string, yearEnd: string, entityId: number | null = null) {
  const notes = (() => { try { return JSON.parse(r.notes) as Record<string, string>; } catch { return {}; } })();
  const t = f.quarterTotals, y = f.yearTotals;
  const tables: PdfTable[] = [
    { title: "The quarter and the year so far", note: `Whole weeks${f.weeks.fromDate ? ` from w/c ${day(f.weeks.fromDate)}` : ""}${f.weeks.toDate ? ` to w/c ${day(f.weeks.toDate)}` : ""}`, head: ["", "Projected", "Real", "Difference"], widths: [60, 25, 25, 25], width: 180, rows: [
      { cells: ["This quarter"], heading: true },
      { cells: ["Money in", t.projIn, t.actIn, p2(t.actIn - t.projIn)] },
      { cells: ["Money out", -t.projOut, -t.actOut, p2(t.projOut - t.actOut)] },
      { cells: ["Net", p2(t.projIn - t.projOut), p2(t.actIn - t.actOut), p2(t.actIn - t.actOut - t.projIn + t.projOut)], bold: true, rule: true },
      { cells: ["The year so far"], heading: true },
      { cells: ["Money in", y.projIn, y.actIn, p2(y.actIn - y.projIn)] },
      { cells: ["Money out", -y.projOut, -y.actOut, p2(y.projOut - y.actOut)] },
      { cells: ["Net", p2(y.projIn - y.projOut), p2(y.actIn - y.actOut), p2(y.actIn - y.actOut - y.projIn + y.projOut)], bold: true, rule: true },
    ] },
    { title: "This quarter by Sage code, biggest difference first", head: ["Sage code", "Projected", "Real", "Difference", "Comment"], widths: [60, 22, 22, 22, 110], rows:
      f.rows.map(x => ({ cells: [`${x.dir === "in" ? "In" : "Out"} · ${x.code ?? "not coded"}${x.name ? ` ${x.name}` : ""}`, x.projected, x.actual, x.dir === "in" ? x.diff : -x.diff, notes[`${x.dir}|${x.code ?? ""}`] ?? ""] })) },
    { title: "Re-forecast: the real figures rolled in to the quarter end", head: ["", f.version, "Re-forecast", "Difference"], widths: [60, 25, 25, 25], width: 180, rows: [
      { cells: ["Cash at the year end", f.reforecast.before.yearEnd, f.reforecast.after.yearEnd, p2(f.reforecast.after.yearEnd - f.reforecast.before.yearEnd)] },
      { cells: ["Lowest point", f.reforecast.before.lowest.amount, f.reforecast.after.lowest.amount, p2(f.reforecast.after.lowest.amount - f.reforecast.before.lowest.amount)] },
      { cells: ["Profit before tax", f.reforecast.before.profit, f.reforecast.after.profit, p2(f.reforecast.after.profit - f.reforecast.before.profit)] },
      ...(f.reforecast.before.afterTax != null && f.reforecast.after.afterTax != null ? [{ cells: ["Profit after tax", f.reforecast.before.afterTax, f.reforecast.after.afterTax, p2(f.reforecast.after.afterTax - f.reforecast.before.afterTax)] }] : []),
    ] },
    { title: "Comments", head: ["How the quarter went"], widths: [1], rows: [
      ...wrap(r.summary || "(none yet)").map(l => ({ cells: [l] })),
      { cells: ["What we'll do"], heading: true },
      ...wrap(r.actions || "(none yet)").map(l => ({ cells: [l] })),
    ] },
  ];
  const summary: [string, string][] = [
    ["Quarter", `${f.quarter}: ${day(f.start)} to ${day(f.end)}`],
    ["Checked against", f.version],
    ["Net this quarter (real)", money(t.actIn - t.actOut)],
    ["Against the projection", money(t.actIn - t.actOut - t.projIn + t.projOut)],
    ["Re-forecast cash at the year end", money(f.reforecast.after.yearEnd)],
    ["Lowest point from here", f.outlook.lowestAfter ? `${money(f.outlook.lowestAfter.amount)} in w/c ${day(f.outlook.lowestAfter.date)}` : "–"],
    ["Signed off", r.signedAt ? `${r.signedBy ?? "an admin"}, ${day(r.signedAt.toISOString().slice(0, 10))}` : "Not yet (draft)"],
  ];
  return buildProjectionPdf({
    brand: await projectionBrand(entityId),
    company, year: `Year to ${day(yearEnd)}`, version: `Quarter ${f.quarter} review`, saved: r.figuresAt ? day(r.figuresAt.toISOString().slice(0, 10)) : "", summary, tables,
    title: `quarter ${f.quarter} review`, kind: "Quarterly review, figures from", contents: "Contents: the quarter and the year so far · by Sage code with comments · the re-forecast · comments. Real money is the Hub's bank and payment records, with VAT.",
  });
}
const money = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;
