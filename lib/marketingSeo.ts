// Marketing stage 2b (6 Dec 2026): Google Search Console. One Google connection for the Hub (the
// account that owns PSG's Search Console properties); each brand says which property is its site.
// Every Monday the latest settled week is read for each brand: tracked keywords get their position,
// clicks and impressions, and the figures suggest SEO to-dos (each suggested once).
import { prisma } from "@/lib/prisma";
import { openToken, sealToken } from "@/lib/marketingPostingCore";
import { json } from "@/lib/marketingPosting";
import { keywordWeek, pageTotals, queryBody, readRows, settledWeek, suggest, type ScRow } from "@/lib/marketingSeoCore";

const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
export const googleCallback = () => `${origin()}/api/marketing/connect/callback/google`;
export const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
// Search Console (stage 2b), Google Ads (2f) and Business Profile (3b): one sign-in for all three
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/business.manage";

export function googleAuthorizeUrl(state: string): string {
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", redirect_uri: googleCallback(), response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** After Google sign-in: keep the (encrypted) tokens and the account's email. */
export async function finishGoogle(code: string, userId: number): Promise<string> {
  const t = await json(await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", redirect_uri: googleCallback(), grant_type: "authorization_code" }),
  }));
  if (!t.refresh_token) throw new Error("Google didn't give a lasting sign-in: remove PSG Hub from your Google account's third-party access, then connect again");
  const scope = String(t.scope ?? "");
  if (!scope.includes("webmasters") && !scope.includes("adwords") && !scope.includes("business.manage")) throw new Error("No Search Console, Google Ads or Business Profile access was allowed: tick them when Google asks");
  const sites = scope.includes("webmasters") ? await listSites(t.access_token).catch(() => []) : [];
  const adsAllowed = scope.includes("adwords");
  const gbpAllowed = scope.includes("business.manage");
  const data = { tokenEnc: sealToken(t.access_token), refreshEnc: sealToken(t.refresh_token), tokenExpiresAt: new Date(Date.now() + Number(t.expires_in ?? 3600) * 1000), connectedAt: new Date(), connectedById: userId, lastError: null, sites: JSON.stringify(sites), adsAllowed, gbpAllowed };
  await prisma.marketingGoogle.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  return `Google connected: ${sites.length} Search Console site${sites.length === 1 ? "" : "s"} found. Pick each brand's site on the SEO tab.${adsAllowed ? " Google Ads access is on too." : " Google Ads access wasn't ticked, so the Ads tab can't reach Google Ads."}${gbpAllowed ? " Business Profile access is on: choose each brand's location on Email, Google & reviews." : ""}`;
}

/** A working Google access token, refreshed when it's nearly out of date (SEO and, from 2f, Ads). */
export async function liveGoogleToken(): Promise<string> {
  const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 } });
  const token = openToken(g?.tokenEnc), refresh = openToken(g?.refreshEnc);
  if (!g || !refresh) throw new Error("Google isn't connected");
  if (token && g.tokenExpiresAt && g.tokenExpiresAt.getTime() - Date.now() > 120e3) return token;
  const t = await json(await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refresh, client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", grant_type: "refresh_token" }),
  }).catch(e => { throw e; }));
  await prisma.marketingGoogle.update({ where: { id: 1 }, data: { tokenEnc: sealToken(t.access_token), tokenExpiresAt: new Date(Date.now() + Number(t.expires_in ?? 3600) * 1000) } });
  return t.access_token;
}

async function listSites(token: string): Promise<string[]> {
  const r = await json(await fetch("https://www.googleapis.com/webmasters/v3/sites", { headers: { Authorization: `Bearer ${token}` } }));
  return ((r.siteEntry ?? []) as { siteUrl: string; permissionLevel: string }[]).filter(s => s.permissionLevel !== "siteUnverifiedUser").map(s => s.siteUrl).sort();
}

/** Ask Google again which sites the connected account can read (the SEO tab's site list). */
export async function refreshSites(): Promise<string[]> {
  const sites = await listSites(await liveGoogleToken());
  await prisma.marketingGoogle.update({ where: { id: 1 }, data: { sites: JSON.stringify(sites) } });
  return sites;
}

async function searchRows(token: string, site: string, start: string, end: string, terms?: string[]): Promise<ScRow[]> {
  const r = await json(await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(queryBody(start, end, terms)),
  }));
  return readRows(r);
}

export type SeoRun = { week: string; brands: number; keywords: number; todos: number; failed: string[] };

/** Read one settled week for every brand with a site, store keyword weeks, and add suggested to-dos. */
export async function runSeo(now = new Date(), opts: { week?: { start: string; end: string } } = {}): Promise<SeoRun> {
  const week = opts.week ?? settledWeek(now);
  const out: SeoRun = { week: week.start, brands: 0, keywords: 0, todos: 0, failed: [] };
  const token = await liveGoogleToken();
  const brands = await prisma.marketingBrand.findMany({ where: { active: true, searchSite: { not: null } }, select: { id: true, name: true, searchSite: true, keywords: { select: { id: true, term: true, targetPage: true } } } });
  for (const b of brands) {
    try {
      const terms = b.keywords.map(k => k.term);
      // All queries (for page totals) and, separately, the tracked keywords exactly
      const [all, tracked] = await Promise.all([searchRows(token, b.searchSite!, week.start, week.end), terms.length ? searchRows(token, b.searchSite!, week.start, week.end, terms) : Promise.resolve([] as ScRow[])]);
      const weeks = b.keywords.map(k => ({ k, w: keywordWeek(k.term, tracked) }));
      for (const { k, w } of weeks) {
        await prisma.marketingKeywordWeek.upsert({ where: { keywordId_week: { keywordId: k.id, week: week.start } }, create: { keywordId: k.id, week: week.start, ...w }, update: w });
      }
      const ideas = suggest({ keywords: weeks.map(({ k, w }) => ({ term: k.term, targetPage: k.targetPage, ...w })), pages: pageTotals(all).slice(0, 50) });
      for (const s of ideas) {
        const made = await prisma.marketingSeoTask.createMany({ data: [{ brandId: b.id, key: s.key, page: s.page, keyword: s.keyword, issue: s.issue, fix: s.fix, source: "auto" }] }).catch(() => ({ count: 0 }));
        out.todos += made.count;
      }
      out.brands++; out.keywords += weeks.length;
    } catch (e) {
      out.failed.push(`${b.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  await prisma.marketingGoogle.update({ where: { id: 1 }, data: { lastRunAt: new Date(), lastError: out.failed.length ? out.failed.join("; ").slice(0, 500) : null } });
  return out;
}

/** Average Google position over a brand set's tracked keywords for the latest week read (Overview tile). */
export async function averagePosition(brandIds: number[]): Promise<{ now: number | null; before: number | null }> {
  const latest = await prisma.marketingKeywordWeek.findFirst({ where: { keyword: { brandId: { in: brandIds } } }, orderBy: { week: "desc" }, select: { week: true } });
  if (!latest) return { now: null, before: null };
  const rows = await prisma.marketingKeywordWeek.findMany({ where: { keyword: { brandId: { in: brandIds } }, position: { not: null }, week: { in: [latest.week, prevWeek(latest.week)] } }, select: { week: true, position: true } });
  const avg = (w: string) => { const xs = rows.filter(r => r.week === w).map(r => r.position!); return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null; };
  return { now: avg(latest.week), before: avg(prevWeek(latest.week)) };
}
const prevWeek = (w: string) => { const t = new Date(`${w}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - 7); return t.toISOString().slice(0, 10); };
