// Marketing stage 2a (6 Dec 2026): makes, keeps and emails the weekly summary (Mondays) and the
// monthly full report (the 1st, with a PDF). Each report is kept as it was sent, on the Reports tab.
// Who gets them is set on the Reports tab (Toby to start with).
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { nextWeekStart } from "@/lib/marketingBotCore";
import { addDays, due, lastPeriod, previousPeriod, reportEmail, summarise, ukYmd, type ReportData, type ReportKind } from "@/lib/marketingReportsCore";
import { reportPdfBase64 } from "@/lib/marketingReportPdf";
import { fromAds } from "@/lib/marketingAdsCore";

const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");

/** A UK day range as instants: from midnight-ish at the start to the end of the last day. */
const span = (start: string, end: string) => ({ gte: new Date(`${addDays(start, -1)}T12:00:00Z`), lt: new Date(`${addDays(end, 1)}T12:00:00Z`) });

/** Work the figures out for a period, from the posts the Hub sent and the channel figures. */
export async function gather(kind: ReportKind, start: string, end: string, now = new Date()): Promise<ReportData> {
  const prev = previousPeriod(kind, start, end);
  const months = [...new Set([start.slice(0, 7), end.slice(0, 7)])];
  const [brands, posted, failed, waiting, metrics, leads, adSpend, sales] = await Promise.all([
    prisma.marketingBrand.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true, budgets: { where: { month: { in: months } }, select: { cap: true } } } }),
    prisma.marketingPost.findMany({ where: { status: "posted", publishedAt: span(start, end) }, orderBy: { publishedAt: "asc" }, select: { brandId: true, title: true, channel: true, publishedAt: true, postedUrl: true } }),
    prisma.marketingPost.findMany({ where: { status: "failed", scheduledAt: span(start, end) }, select: { brandId: true } }),
    prisma.marketingPost.findMany({ where: { status: { in: ["approved", "scheduled"] }, scheduledAt: span(start, end), lastError: { not: null } }, select: { brandId: true } }),
    prisma.marketingMetric.findMany({ where: { day: { gte: prev.start, lte: end } }, select: { brandId: true, day: true, reach: true, engagement: true, clicks: true } }),
    prisma.marketingLead.findMany({ where: { createdAt: span(prev.start, end) }, select: { source: true, status: true, createdAt: true } }),
    prisma.marketingAdSpend.groupBy({ by: ["brandId"], where: { day: { gte: start, lte: end } }, _sum: { cost: true } }),
    prisma.marketingSale.findMany({ where: { day: { gte: start, lte: end } }, select: { day: true, total: true, adId: true, source: true, medium: true } }),
  ]);
  let nextBatch: ReportData["nextBatch"] = null;
  if (kind === "weekly") {
    const week = nextWeekStart(now);
    const b = await prisma.marketingBatch.findUnique({ where: { weekStart: week }, select: { approvedAt: true, _count: { select: { posts: true } } } });
    if (b) nextBatch = { weekStart: week, posts: b._count.posts, approved: !!b.approvedAt };
  }
  return summarise({
    kind, start, end, nextBatch,
    brands: brands.map(b => ({ id: b.id, name: b.name, color: b.color, cap: b.budgets.length ? b.budgets.reduce((s, x) => s + x.cap, 0) : null, adSpend: adSpend.find(x => x.brandId === b.id)?._sum.cost ?? null })),
    posted: posted.map(p => ({ brandId: p.brandId, title: p.title, channel: p.channel, day: ukYmd(p.publishedAt!), url: p.postedUrl })),
    failed, waiting, metrics,
    sales: sales.map(s => ({ day: s.day, total: s.total, fromAds: fromAds(s) })),
    leads: leads.map(l => ({ source: l.source, status: l.status, day: ukYmd(l.createdAt) })),
  });
}

/** Make (or refresh, if not yet sent) the report for a period and keep it. */
export async function makeReport(kind: ReportKind, start: string, end: string, now = new Date()) {
  const existing = await prisma.marketingReport.findUnique({ where: { kind_periodStart: { kind, periodStart: start } } });
  if (existing?.sentAt) return existing;
  const data = JSON.stringify(await gather(kind, start, end, now));
  return prisma.marketingReport.upsert({ where: { kind_periodStart: { kind, periodStart: start } }, create: { kind, periodStart: start, periodEnd: end, data }, update: { data, periodEnd: end } });
}

export async function reportRecipients(): Promise<{ id: number; name: string; email: string | null }[]> {
  const s = await prisma.marketingSettings.findUnique({ where: { id: 1 }, select: { reportUserIds: true } });
  let ids: number[] = [];
  try { ids = (JSON.parse(s?.reportUserIds ?? "[]") as unknown[]).map(Number).filter(Number.isInteger); } catch { /* none */ }
  return ids.length ? prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : [];
}

/** Email a report to the people set on the Reports tab, once. Returns who it went to. */
export async function sendReport(id: number, opts: { again?: boolean } = {}): Promise<{ sent: string[]; skipped?: string }> {
  const people = (await reportRecipients()).filter(p => p.email);
  if (!people.length) return { sent: [], skipped: "Nobody is set to get marketing reports" };
  if (!mailConfigured()) return { sent: [], skipped: "Email isn't set up on this server" };
  // Claim it first, so two runs at once can't both send it
  const claim = await prisma.marketingReport.updateMany({ where: { id, ...(opts.again ? {} : { sentAt: null }) }, data: { sentAt: new Date() } });
  if (!claim.count) return { sent: [], skipped: "Already sent" };
  const r = await prisma.marketingReport.findUniqueOrThrow({ where: { id } });
  const data = JSON.parse(r.data) as ReportData;
  const mail = reportEmail(data, `${origin()}/marketing?tab=reports&report=${r.id}`);
  const attachments = data.kind === "monthly" ? [{ name: `PSG marketing report ${data.start.slice(0, 7)}.pdf`, contentType: "application/pdf", base64: await reportPdfBase64(data) }] : undefined;
  const sent: string[] = [];
  for (const p of people) {
    try { await sendEmail({ keep: { kind: "marketing-report" }, to: p.email!, subject: mail.subject, html: mail.html, attachments }); sent.push(p.name); }
    catch (e) { console.error("[marketing report email]", e instanceof Error ? e.message : e); }
  }
  if (!sent.length) { if (!opts.again) await prisma.marketingReport.update({ where: { id }, data: { sentAt: null } }); }
  else await prisma.marketingReport.update({ where: { id }, data: { sentTo: sent.join(", ") } });
  return { sent };
}

/** The daily job: on Mondays (catching up to Wednesday) the weekly summary; on the 1st (to the 3rd) the monthly report. */
export async function runReports(now = new Date()): Promise<string[]> {
  const done: string[] = [];
  for (const kind of ["weekly", "monthly"] as const) {
    if (!due(kind, now)) continue;
    const { start, end } = lastPeriod(kind, now);
    const r = await makeReport(kind, start, end, now);
    if (r.sentAt) continue;
    const s = await sendReport(r.id);
    done.push(`${kind} ${start}: ${s.sent.length ? `sent to ${s.sent.join(", ")}` : s.skipped ?? "not sent"}`);
  }
  return done;
}
