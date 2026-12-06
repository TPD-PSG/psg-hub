// Marketing stage 2a (6 Dec 2026): the weekly summary and the monthly full report. Pure rules: the
// periods (UK, Monday to Sunday; calendar months), the totals and changes, and the email. The
// database side is lib/marketingReports.ts. Figures only come from real records: posts the Hub sent,
// and the daily channel figures pulled from LinkedIn and Meta. Leads, ad spend and Google positions
// arrive with stages 2b-2f and say so until then.

export type ReportKind = "weekly" | "monthly";

// ── UK dates as YYYY-MM-DD ────────────────────────────────────────────────────────────────────
export const ukYmd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const addDays = (ymd: string, n: number) => { const t = new Date(`${ymd}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const weekday = (ymd: string) => (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
export const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86400e3);

/** The period a report covers. Weekly: last Monday to Sunday. Monthly: last calendar month. */
export function lastPeriod(kind: ReportKind, now = new Date()): { start: string; end: string } {
  const today = ukYmd(now);
  if (kind === "weekly") {
    const thisMonday = addDays(today, -weekday(today));
    return { start: addDays(thisMonday, -7), end: addDays(thisMonday, -1) };
  }
  const firstThis = `${today.slice(0, 7)}-01`;
  const end = addDays(firstThis, -1);
  return { start: `${end.slice(0, 7)}-01`, end };
}

/** The same length of time just before, to compare with. Months compare with the month before. */
export function previousPeriod(kind: ReportKind, start: string, end: string): { start: string; end: string } {
  if (kind === "weekly") return { start: addDays(start, -7), end: addDays(end, -7) };
  const pEnd = addDays(start, -1);
  return { start: `${pEnd.slice(0, 7)}-01`, end: pEnd };
}

/** Is it time to send? Weekly from Monday (catching up to Wednesday); monthly on the 1st (catching up to the 3rd). */
export function due(kind: ReportKind, now = new Date()): boolean {
  const today = ukYmd(now);
  return kind === "weekly" ? weekday(today) <= 2 : Number(today.slice(8, 10)) <= 3;
}

export function periodLabel(kind: ReportKind, start: string, end: string): string {
  const d = (s: string, o: Intl.DateTimeFormatOptions) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  return kind === "monthly" ? d(start, { month: "long", year: "numeric" }) : `${d(start, { day: "numeric", month: "short" })} – ${d(end, { day: "numeric", month: "short", year: "numeric" })}`;
}

// ── Figures ───────────────────────────────────────────────────────────────────────────────────
export type Figures = { reach: number; engagement: number; clicks: number };
export type ReportBrand = {
  id: number; name: string; color: string | null;
  posted: number; failed: number; waiting: number;
  byChannel: Record<string, number>;
  now: Figures; before: Figures; hasMetrics: boolean;
  cap: number | null;
  /** Google Ads spend in the period (stage 2f); missing on older reports and brands without Google Ads. */
  adSpend?: number | null;
  top: { title: string; channel: string | null; day: string; url: string | null }[];
};
export type ReportData = {
  kind: ReportKind; start: string; end: string; label: string;
  brands: ReportBrand[];
  totals: { posted: number; failed: number; waiting: number; now: Figures; before: Figures; hasMetrics: boolean };
  nextBatch: { weekStart: string; posts: number; approved: boolean } | null;
  /** Leads that came in (stage 2e). Missing on reports made before leads arrived. */
  leads?: ReportLeads;
  /** Online sales from Shopify (stage 2f), when a shop is connected. */
  sales?: { orders: number; total: number; fromAds: number };
  notYet: string[];
};
export type ReportLeads = { now: number; before: number; added: number; bySource: { label: string; total: number }[] };

export type ReportInput = {
  kind: ReportKind; start: string; end: string;
  brands: { id: number; name: string; color: string | null; cap: number | null; adSpend?: number | null }[];
  posted: { brandId: number | null; title: string; channel: string | null; day: string; url: string | null }[];
  failed: { brandId: number | null }[];
  waiting: { brandId: number | null }[];
  metrics: { brandId: number; day: string; reach: number; engagement: number; clicks: number }[];
  nextBatch?: ReportData["nextBatch"];
  leads?: { source: string; status: string; day: string }[];
  sales?: { day: string; total: number; fromAds: boolean }[];
};

const zero = (): Figures => ({ reach: 0, engagement: 0, clicks: 0 });
const addTo = (f: Figures, m: Figures) => { f.reach += m.reach; f.engagement += m.engagement; f.clicks += m.clicks; };

export const NOT_YET = ["Google positions (on Marketing › SEO for now)"];
const LEAD_LABELS: [string, string][] = [["website", "Website form"], ["email", "Enquiries inbox"], ["manual", "Typed in"]];

/** Leads in the period against the period before, and how many have gone to BD. */
export function leadFigures(leads: { source: string; status: string; day: string }[], start: string, end: string, prev: { start: string; end: string }): ReportLeads {
  const now = leads.filter(l => l.day >= start && l.day <= end);
  return {
    now: now.length,
    before: leads.filter(l => l.day >= prev.start && l.day <= prev.end).length,
    added: now.filter(l => l.status === "added").length,
    bySource: LEAD_LABELS.map(([k, label]) => ({ label, total: now.filter(l => l.source === k).length })).filter(x => x.total),
  };
}
/** Online sales in the period, and the part traced to ads. */
export function salesFigures(sales: { day: string; total: number; fromAds: boolean }[], start: string, end: string) {
  const now = sales.filter(s => s.day >= start && s.day <= end);
  const r = (x: number) => Math.round(x * 100) / 100;
  return { orders: now.length, total: r(now.reduce((a, s) => a + s.total, 0)), fromAds: r(now.filter(s => s.fromAds).reduce((a, s) => a + s.total, 0)) };
}
export const salesLine = (s: { orders: number; total: number; fromAds: number }) =>
  `Online sales: £${s.total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} from ${s.orders} order${s.orders === 1 ? "" : "s"}, £${s.fromAds.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} traced to ads.`;
export const leadLine = (l: ReportLeads) =>
  `${l.now} lead${l.now === 1 ? "" : "s"} came in${change(l.now, l.before) ? ` (${change(l.now, l.before)})` : ""}${l.now ? `, ${l.added} added to BD` : ""}${l.bySource.length ? `: ${l.bySource.map(x => `${x.label} ${x.total}`).join(", ")}` : ""}.`;

export function summarise(i: ReportInput): ReportData {
  const prev = previousPeriod(i.kind, i.start, i.end);
  const inNow = (d: string) => d >= i.start && d <= i.end;
  const inBefore = (d: string) => d >= prev.start && d <= prev.end;
  const brands: ReportBrand[] = i.brands.map(b => {
    const posted = i.posted.filter(p => p.brandId === b.id && inNow(p.day));
    const byChannel: Record<string, number> = {};
    for (const p of posted) byChannel[p.channel ?? "other"] = (byChannel[p.channel ?? "other"] ?? 0) + 1;
    const now = zero(), before = zero();
    let hasMetrics = false;
    for (const m of i.metrics.filter(x => x.brandId === b.id)) {
      if (inNow(m.day)) { addTo(now, m); hasMetrics = true; } else if (inBefore(m.day)) addTo(before, m);
    }
    return {
      id: b.id, name: b.name, color: b.color,
      posted: posted.length, failed: i.failed.filter(p => p.brandId === b.id).length, waiting: i.waiting.filter(p => p.brandId === b.id).length,
      byChannel, now, before, hasMetrics, cap: b.cap, adSpend: b.adSpend ?? null,
      top: posted.slice(0, i.kind === "monthly" ? 10 : 5).map(p => ({ title: p.title, channel: p.channel, day: p.day, url: p.url })),
    };
  });
  const totals = { posted: 0, failed: 0, waiting: 0, now: zero(), before: zero(), hasMetrics: false };
  for (const b of brands) { totals.posted += b.posted; totals.failed += b.failed; totals.waiting += b.waiting; addTo(totals.now, b.now); addTo(totals.before, b.before); totals.hasMetrics ||= b.hasMetrics; }
  return { kind: i.kind, start: i.start, end: i.end, label: periodLabel(i.kind, i.start, i.end), brands, totals, nextBatch: i.nextBatch ?? null, ...(i.leads ? { leads: leadFigures(i.leads, i.start, i.end, prev) } : {}), ...(i.sales?.length ? { sales: salesFigures(i.sales, i.start, i.end) } : {}), notYet: NOT_YET };
}

/** "+12%" / "−5%" / "new" / "" against the period before. */
export function change(now: number, before: number): string {
  if (!before) return now ? "new" : "";
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? "same" : `${p > 0 ? "+" : "−"}${Math.abs(p)}%`;
}

// ── Email ─────────────────────────────────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (x: number) => x.toLocaleString("en-GB");
const CH: Record<string, string> = { linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", google_business: "Google Business", blog: "Blog", email: "Email" };
export const channelName = (c: string | null) => (c ? CH[c] ?? c : "Other");

/** "£120 of £400 cap" / "£120" / "—": a brand's Google Ads spend in the period, with the month's cap. */
export const adCell = (b: { adSpend?: number | null; cap: number | null }) =>
  b.adSpend == null ? (b.cap == null ? "—" : `cap £${n(b.cap)}`) : `£${n(Math.round(b.adSpend))}${b.cap == null ? "" : ` of £${n(b.cap)} cap`}`;

export function reportEmail(d: ReportData, link: string): { subject: string; html: string } {
  const weekly = d.kind === "weekly";
  const subject = `${weekly ? "Marketing summary" : "Marketing report"}: ${d.label}`;
  const th = `style="text-align:left;padding:6px 10px;border-bottom:1px solid #ddd;font-size:12px;color:#555"`;
  const td = `style="padding:6px 10px;border-bottom:1px solid #eee"`;
  const fig = (now: number, before: number, has: boolean) => (has ? `${n(now)} <span style="color:#777">${esc(change(now, before))}</span>` : `<span style="color:#999">—</span>`);
  const rows = d.brands.map(b => `<tr><td ${td}><b>${esc(b.name)}</b></td><td ${td}>${b.posted}${b.failed ? ` <span style="color:#c00">(${b.failed} failed)</span>` : ""}</td><td ${td}>${fig(b.now.reach, b.before.reach, b.hasMetrics)}</td><td ${td}>${fig(b.now.engagement, b.before.engagement, b.hasMetrics)}</td><td ${td}>${fig(b.now.clicks, b.before.clicks, b.hasMetrics)}</td><td ${td}>${esc(adCell(b))}</td></tr>`).join("");
  const top = d.brands.flatMap(b => b.top.map(t => ({ ...t, brand: b.name }))).slice(0, weekly ? 6 : 12)
    .map(t => `<li>${esc(t.brand)} · ${esc(channelName(t.channel))} · ${t.url ? `<a href="${esc(t.url)}">${esc(t.title)}</a>` : esc(t.title)}</li>`).join("");
  const batch = d.nextBatch ? `<p>Next week's batch (w/c ${esc(d.nextBatch.weekStart)}): ${d.nextBatch.posts} post${d.nextBatch.posts === 1 ? "" : "s"}, ${d.nextBatch.approved ? "approved" : "<b>waiting for approval</b>"}.</p>` : "";
  const noMetrics = d.totals.hasMetrics ? "" : `<p style="color:#777">Reach and engagement fill in once LinkedIn and Meta are connected (Marketing › Brands, budgets &amp; approvers).</p>`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;max-width:680px">
<h2 style="margin:0 0 4px">${esc(weekly ? "Weekly marketing summary" : "Monthly marketing report")}</h2>
<p style="margin:0 0 16px;color:#555">${esc(d.label)}${weekly ? "" : " · the full report is attached as a PDF"}</p>
<p><b>${d.totals.posted}</b> post${d.totals.posted === 1 ? "" : "s"} went out${d.totals.failed ? `, <b style="color:#c00">${d.totals.failed} failed</b>` : ""}${d.totals.waiting ? `, ${d.totals.waiting} waiting to go` : ""}.${d.totals.hasMetrics ? ` Reach ${n(d.totals.now.reach)} (${esc(change(d.totals.now.reach, d.totals.before.reach) || "no earlier figure")}), engagement ${n(d.totals.now.engagement)} (${esc(change(d.totals.now.engagement, d.totals.before.engagement) || "no earlier figure")}).` : ""}</p>
<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th ${th}>Brand</th><th ${th}>Posts</th><th ${th}>Reach</th><th ${th}>Engagement</th><th ${th}>Clicks</th><th ${th}>Ad spend</th></tr>${rows}</table>
${noMetrics}
${d.leads ? `<p>${esc(leadLine(d.leads))}</p>` : ""}
${d.sales ? `<p>${esc(salesLine(d.sales))}</p>` : ""}
${top ? `<h3 style="margin:20px 0 6px;font-size:15px">What went out</h3><ul style="padding-left:18px;margin:0">${top}</ul>` : ""}
${batch}
<p style="color:#777;font-size:12px">Not in this ${weekly ? "summary" : "report"} yet: ${d.notYet.map(esc).join("; ")}.</p>
<p><a href="${esc(link)}">Open Marketing › Reports in the PSG Hub</a></p></div>`;
  return { subject, html };
}
