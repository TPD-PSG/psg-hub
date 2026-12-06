// Marketing stage 2f (6 Dec 2026): Google Ads. Rules shared by the routes, the hourly ads check and
// the page, kept free of the database so tests can check them:
// - an ad (a Google search ad: headlines, descriptions, a page, keywords, a daily budget and a
//   highest cost per click) is drafted in the Hub, approved by the brand's approver, then made in
//   Google Ads;
// - each brand's spend is read from Google; at the month's cap the brand's live campaigns are paused
//   (and switched back on next month); an ad over its highest cost per click for 7 days running is
//   paused and flagged;
// - each month's Google spend is matched with Google's invoices filed in the Hub (which go to Sage).

export const AD_STATUSES = [
  { key: "draft", label: "Draft", color: "#9ca3af" },
  { key: "approved", label: "Approved", color: "#60a5fa" },
  { key: "live", label: "Live", color: "#10b981" },
  { key: "paused", label: "Paused", color: "#f59e0b" },
  { key: "ended", label: "Ended", color: "#6b7280" },
  { key: "failed", label: "Failed", color: "#ef4444" },
] as const;
export type AdStatus = (typeof AD_STATUSES)[number]["key"];
export const adStatusLabel = (k: string) => AD_STATUSES.find(s => s.key === k)?.label ?? k;

export const HEADLINE_MAX = 30;
export const DESCRIPTION_MAX = 90;
export const MATCH_TYPES = ["PHRASE", "EXACT", "BROAD"] as const;

const lines = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : []).map(x => String(x ?? "").trim().replace(/\s+/g, " ")).filter(Boolean);
const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };

export type AdInput = {
  name: string; headlines: string[]; descriptions: string[]; finalUrl: string; keywords: string[]; matchType: (typeof MATCH_TYPES)[number];
  dailyBudget: number; maxCpc: number; campaignId: number | null;
};

/** An ad from the page, checked against Google's rules: 3–15 headlines of up to 30 characters,
 *  2–4 descriptions of up to 90, a web page, at least one keyword, a daily budget and a highest
 *  cost per click (the target the 7-day rule checks). */
export function adInput(b: Record<string, unknown>): { ad: AdInput } | { error: string } {
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
  if (!name) return { error: "Give the ad a name" };
  const headlines = [...new Set(lines(b.headlines))];
  const descriptions = [...new Set(lines(b.descriptions))];
  if (headlines.length < 3 || headlines.length > 15) return { error: "Google needs 3 to 15 different headlines" };
  const longH = headlines.find(h => h.length > HEADLINE_MAX);
  if (longH) return { error: `"${longH}" is over ${HEADLINE_MAX} characters` };
  if (descriptions.length < 2 || descriptions.length > 4) return { error: "Google needs 2 to 4 different descriptions" };
  const longD = descriptions.find(h => h.length > DESCRIPTION_MAX);
  if (longD) return { error: `A description is over ${DESCRIPTION_MAX} characters: "${longD.slice(0, 40)}…"` };
  const finalUrl = typeof b.finalUrl === "string" ? b.finalUrl.trim() : "";
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(finalUrl)) return { error: "The page the ad links to must be a full https:// address" };
  const keywords = [...new Set(lines(b.keywords).map(k => k.toLowerCase().replace(/^["[]|["\]]$/g, "").slice(0, 80)))].slice(0, 50);
  if (!keywords.length) return { error: "Add at least one keyword, one per line" };
  const matchType = MATCH_TYPES.includes(b.matchType as never) ? (b.matchType as AdInput["matchType"]) : "PHRASE";
  const dailyBudget = money(b.dailyBudget);
  if (!dailyBudget || dailyBudget > 1000) return { error: "Set a daily budget (£1,000 at most)" };
  const maxCpc = money(b.maxCpc);
  if (!maxCpc || maxCpc > 100) return { error: "Set the highest cost per click you'll pay" };
  if (maxCpc > dailyBudget) return { error: "The highest cost per click can't be more than the daily budget" };
  const cid = Number(b.campaignId);
  return { ad: { name, headlines, descriptions, finalUrl, keywords, matchType, dailyBudget, maxCpc, campaignId: Number.isInteger(cid) && cid > 0 ? cid : null } };
}

/** The ad's page with tracking tags, so its visits and Shopify sales can be traced back to it. */
export function trackedUrl(finalUrl: string, adId: number): string {
  try {
    const u = new URL(finalUrl);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "google");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "cpc");
    u.searchParams.set("utm_campaign", `hub-ad-${adId}`);
    return u.toString();
  } catch {
    return finalUrl;
  }
}

/** "123-456-7890" or "1234567890" → "1234567890"; anything else → null. */
export function customerId(v: unknown): string | null {
  const d = String(v ?? "").replace(/[\s-]/g, "");
  return /^\d{10}$/.test(d) ? d : null;
}
export const showCustomerId = (d: string | null | undefined) => (d && d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d ?? "");

// ── Spend against the cap ────────────────────────────────────────────────────────────────────────
export type CapState = { spend: number; cap: number | null; share: number | null; level: "none" | "ok" | "near" | "over" };
/** Where a brand's month stands: near at 90%, over at 100% (then its campaigns are paused). */
export function capState(spend: number, cap: number | null): CapState {
  const s = Math.round(spend * 100) / 100;
  if (cap == null || cap <= 0) return { spend: s, cap: null, share: null, level: "none" };
  const share = s / cap;
  return { spend: s, cap, share, level: share >= 1 ? "over" : share >= 0.9 ? "near" : "ok" };
}

// ── The 7-day cost-per-click rule ────────────────────────────────────────────────────────────────
export type AdDay = { day: string; cost: number; clicks: number };
/** Pause an ad when each of the last 7 days (ending yesterday) had clicks and cost more per click
 *  than its highest cost per click. A day without clicks breaks the run: it can't be judged. */
export function overTarget(days: AdDay[], maxCpc: number, yesterday: string): { over: boolean; avgCpc: number | null } {
  const want = Array.from({ length: 7 }, (_, i) => { const t = new Date(`${yesterday}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - i); return t.toISOString().slice(0, 10); });
  const byDay = new Map(days.map(d => [d.day, d]));
  const run = want.map(w => byDay.get(w));
  const cost = run.reduce((n, d) => n + (d?.cost ?? 0), 0), clicks = run.reduce((n, d) => n + (d?.clicks ?? 0), 0);
  const avgCpc = clicks ? Math.round((cost / clicks) * 100) / 100 : null;
  const over = run.every(d => d && d.clicks > 0 && d.cost / d.clicks > maxCpc);
  return { over, avgCpc };
}

// ── Matching Google's invoices (which go to Sage) ────────────────────────────────────────────────
export type Billing = "monthly" | "receipts";
/** Which month an invoice pays for. Monthly invoicing: Google invoices early in the next month for
 *  the month before. Card receipts: the month they're dated in. */
export function invoiceMonth(issued: string, billing: Billing): string {
  if (billing === "receipts") return issued.slice(0, 7);
  const [y, m] = issued.slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}
/** When a month's invoices should all be in: the 15th of the next month (monthly), or the 3rd (receipts). */
export function monthSettled(month: string, today: string, billing: Billing): boolean {
  const [y, m] = month.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, billing === "monthly" ? 15 : 3)).toISOString().slice(0, 10);
  return today >= next;
}
export type SageMatch = { google: number; invoiced: number; gap: number; state: "waiting" | "matched" | "gap" | "none" };
/** Google's figure against the invoices filed in the Hub for that month. A gap over £1 (or 1%) once
 *  the month has settled is flagged for Finance. */
export function sageMatch(google: number, invoiced: number, settled: boolean): SageMatch {
  const g = Math.round(google * 100) / 100, i = Math.round(invoiced * 100) / 100;
  const gap = Math.round((i - g) * 100) / 100;
  if (!g && !i) return { google: g, invoiced: i, gap, state: "none" };
  if (Math.abs(gap) <= Math.max(1, g * 0.01)) return { google: g, invoiced: i, gap, state: "matched" };
  return { google: g, invoiced: i, gap, state: settled ? "gap" : "waiting" };
}
/** Does an invoice belong to this account? When several brands share Google as a supplier, the
 *  invoice must mention the brand's Google Ads account number. */
export function invoiceForAccount(text: string, cid: string, shared: boolean): boolean {
  if (!shared) return true;
  return new RegExp(`(^|\\D)${cid.slice(0, 3)}[-\\s]?${cid.slice(3, 6)}[-\\s]?${cid.slice(6)}(\\D|$)`).test(text);
}

// ── Google Ads requests (shapes only; lib/marketingAds.ts sends them) ─────────────────────────────
const micros = (pounds: number) => String(Math.round(pounds * 1e6));

/** One request that makes the whole ad in Google Ads: a budget, a UK search campaign, an ad group
 *  with the highest cost per click as its bid, the responsive search ad and its keywords. */
export function createOperations(cid: string, a: AdInput & { id: number; brandName: string }) {
  const r = (kind: string, n: number) => `customers/${cid}/${kind}/-${n}`;
  const label = `${a.brandName} · ${a.name} (Hub ${a.id})`.slice(0, 250);
  return [
    { campaignBudgetOperation: { create: { resourceName: r("campaignBudgets", 1), name: label, amountMicros: micros(a.dailyBudget), deliveryMethod: "STANDARD", explicitlyShared: false } } },
    { campaignOperation: { create: {
      resourceName: r("campaigns", 2), name: label, status: "ENABLED", advertisingChannelType: "SEARCH", campaignBudget: r("campaignBudgets", 1), manualCpc: {},
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false },
      containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
    } } },
    { campaignCriterionOperation: { create: { campaign: r("campaigns", 2), location: { geoTargetConstant: "geoTargetConstants/2826" } } } },
    { adGroupOperation: { create: { resourceName: r("adGroups", 3), name: a.name.slice(0, 250), campaign: r("campaigns", 2), status: "ENABLED", type: "SEARCH_STANDARD", cpcBidMicros: micros(a.maxCpc) } } },
    { adGroupAdOperation: { create: { adGroup: r("adGroups", 3), status: "ENABLED", ad: { finalUrls: [trackedUrl(a.finalUrl, a.id)], responsiveSearchAd: { headlines: a.headlines.map(text => ({ text })), descriptions: a.descriptions.map(text => ({ text })) } } } } },
    ...a.keywords.map(text => ({ adGroupCriterionOperation: { create: { adGroup: r("adGroups", 3), status: "ENABLED", keyword: { text, matchType: a.matchType } } } })),
  ];
}

/** The made campaign and ad from Google's reply (results come back in the order sent). */
export function createdIds(reply: { mutateOperationResponses?: Record<string, { resourceName?: string }>[] }) {
  const all = (reply.mutateOperationResponses ?? []).flatMap(o => Object.values(o).map(v => v?.resourceName ?? ""));
  return {
    campaign: all.find(n => /\/campaigns\/\d+$/.test(n)) ?? null,
    adGroupAd: all.find(n => /\/adGroupAds\/\d+~\d+$/.test(n)) ?? null,
  };
}

/** Google Ads query rows → day figures. cost_micros comes back as a string. */
export function dayRows(rows: { segments?: { date?: string }; metrics?: { costMicros?: string | number; clicks?: string | number; impressions?: string | number; conversions?: number } }[]) {
  return rows.map(x => ({
    day: x.segments?.date ?? "",
    cost: Math.round(Number(x.metrics?.costMicros ?? 0) / 1e4) / 100,
    clicks: Number(x.metrics?.clicks ?? 0),
    impressions: Number(x.metrics?.impressions ?? 0),
    conversions: Number(x.metrics?.conversions ?? 0),
  })).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.day));
}

/** Add up what a set of days cost and brought in. */
export function totals(days: { cost: number; clicks: number; impressions?: number; conversions?: number }[]) {
  type T = { cost: number; clicks: number; impressions: number; conversions: number };
  const t = days.reduce<T>((a, d) => ({ cost: a.cost + d.cost, clicks: a.clicks + d.clicks, impressions: a.impressions + (d.impressions ?? 0), conversions: a.conversions + (d.conversions ?? 0) }), { cost: 0, clicks: 0, impressions: 0, conversions: 0 });
  return { ...t, cost: Math.round(t.cost * 100) / 100, cpc: t.clicks ? Math.round((t.cost / t.clicks) * 100) / 100 : null };
}

// ── Shopify sales (off until a brand names its shop and SHOPIFY_CLIENT_ID/SECRET are set) ─────────
/** "psg-rentals", "psg-rentals.myshopify.com" or its admin address → "psg-rentals.myshopify.com". */
export function shopDomain(v: unknown): string | null {
  const s = String(v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const name = s.endsWith(".myshopify.com") ? s.slice(0, -".myshopify.com".length) : s;
  return /^[a-z0-9][a-z0-9-]{1,60}$/.test(name) ? `${name}.myshopify.com` : null;
}

/** What a sale came from, by the tags on the visit that led to it: hub-ad-12, hub-post-5, hub-camp-3. */
export function attribute(utm: { source?: string | null; medium?: string | null; campaign?: string | null } | null | undefined) {
  const campaign = (utm?.campaign ?? "").trim().toLowerCase();
  const n = (p: string) => { const m = campaign.match(new RegExp(`^hub-${p}-(\\d+)$`)); return m ? Number(m[1]) : null; };
  return {
    source: utm?.source?.trim().slice(0, 80) || null, medium: utm?.medium?.trim().slice(0, 80) || null, campaign: campaign.slice(0, 120) || null,
    adId: n("ad"), postId: n("post"), campaignId: n("camp"),
  };
}

export const ORDERS_QUERY = `query Orders($q: String!, $after: String) {
  orders(first: 100, after: $after, query: $q, sortKey: CREATED_AT) {
    edges { node { id createdAt currentTotalPriceSet { shopMoney { amount currencyCode } }
      customerJourneySummary { lastVisit { utmParameters { source medium campaign } } firstVisit { utmParameters { source medium campaign } } } } }
    pageInfo { hasNextPage endCursor }
  }
}`;
type Utm = { source?: string | null; medium?: string | null; campaign?: string | null };
export type ShopOrder = { id: string; createdAt: string; currentTotalPriceSet?: { shopMoney?: { amount?: string; currencyCode?: string } }; customerJourneySummary?: { lastVisit?: { utmParameters?: Utm | null } | null; firstVisit?: { utmParameters?: Utm | null } | null } | null };
/** A Shopify order as a sale: the last tagged visit wins, else the first. */
export function saleFrom(o: ShopOrder, ukDay: (d: Date) => string) {
  const j = o.customerJourneySummary;
  const utm = j?.lastVisit?.utmParameters?.campaign || j?.lastVisit?.utmParameters?.source ? j.lastVisit!.utmParameters : j?.firstVisit?.utmParameters;
  return {
    orderId: o.id, day: ukDay(new Date(o.createdAt)),
    total: Math.round(Number(o.currentTotalPriceSet?.shopMoney?.amount ?? 0) * 100) / 100,
    currency: o.currentTotalPriceSet?.shopMoney?.currencyCode ?? "GBP",
    ...attribute(utm),
  };
}
/** Sales traced to ads: an order tagged with a Hub ad, or arriving from paid Google search. */
export const fromAds = (s: { adId: number | null; source: string | null; medium: string | null }) => !!s.adId || (s.source === "google" && ["cpc", "ppc", "paid"].includes(s.medium ?? ""));
