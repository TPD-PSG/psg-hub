// Marketing stage 2f (6 Dec 2026): Google Ads in the database and against Google. Uses the Hub's one
// Google connection (Marketing › SEO › Connect Google, which now also asks for Google Ads) plus
// GOOGLE_ADS_DEVELOPER_TOKEN (and GOOGLE_ADS_LOGIN_CUSTOMER_ID when the accounts sit under a
// manager account) in Railway. Each brand names its Google Ads account number on the Ads tab.
// The hourly check (instrumentation.ts, live server only) reads spend and results, pauses a brand's
// campaigns at the month's cap (and switches them back on next month), and pauses an ad over its
// highest cost per click for 7 days running. Nothing is made in Google until a brand approver approves.
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { liveGoogleToken } from "@/lib/marketingSeo";
import { ukMonth } from "@/lib/marketing";
import { addDays, ukYmd } from "@/lib/marketingReportsCore";
import {
  capState, createdIds, createOperations, dayRows, invoiceForAccount, invoiceMonth, monthSettled, overTarget, sageMatch,
  type AdInput, type Billing,
} from "@/lib/marketingAdsCore";

const VERSION = () => (process.env.GOOGLE_ADS_API_VERSION ?? "v26").trim();
export const adsReady = () => !!(process.env.GOOGLE_ADS_DEVELOPER_TOKEN && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const AD_SELECT = {
  id: true, brandId: true, campaignId: true, name: true, headlines: true, descriptions: true, finalUrl: true, keywords: true, matchType: true,
  dailyBudget: true, maxCpc: true, status: true, googleCampaign: true, googleAdGroupAd: true, pausedReason: true, pausedAt: true, lastError: true,
  createdAt: true, approvedAt: true,
  brand: { select: { id: true, name: true, color: true } }, campaign: { select: { id: true, name: true } },
} as const;

/** Stored lists (headlines, descriptions, keywords) back to arrays. */
export const list = (s: string | null | undefined): string[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
export const adOut = <T extends { headlines: string; descriptions: string; keywords: string }>(a: T) => ({ ...a, headlines: list(a.headlines), descriptions: list(a.descriptions), keywords: list(a.keywords) });
export const adData = (a: AdInput) => ({ ...a, headlines: JSON.stringify(a.headlines), descriptions: JSON.stringify(a.descriptions), keywords: JSON.stringify(a.keywords) });

// ── Talking to Google Ads ────────────────────────────────────────────────────────────────────────
type GErr = { error?: { message?: string; details?: { errors?: { message?: string }[] }[] } };
async function gads(cid: string, path: string, body: unknown) {
  if (!adsReady()) throw new Error("Google Ads isn't set up: GOOGLE_ADS_DEVELOPER_TOKEN is missing in Railway");
  const token = await liveGoogleToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN ?? "", "Content-Type": "application/json" };
  const login = (process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID ?? "").replace(/\D/g, "");
  if (login) headers["login-customer-id"] = login;
  const r = await fetch(`https://googleads.googleapis.com/${VERSION()}/customers/${cid}/${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const x = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = x as GErr;
    const detail = e.error?.details?.flatMap(d => d.errors ?? []).map(d => d.message).filter(Boolean).join("; ");
    throw new Error(`Google Ads: ${(detail || e.error?.message || `${r.status} ${r.statusText}`).slice(0, 300)}`);
  }
  return x;
}
type Row = Record<string, Record<string, unknown> | undefined>;
async function query(cid: string, q: string): Promise<Row[]> {
  const rows: Row[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 20; i++) {
    const x = await gads(cid, "googleAds:search", { query: q, ...(pageToken ? { pageToken } : {}) });
    rows.push(...((x.results ?? []) as Row[]));
    pageToken = x.nextPageToken;
    if (!pageToken) break;
  }
  return rows;
}
const setStatus = (cid: string, kind: "campaigns" | "adGroupAds", resourceName: string, status: "ENABLED" | "PAUSED") =>
  gads(cid, `${kind}:mutate`, { operations: [{ update: { resourceName, status }, updateMask: "status" }] });

async function tellApprovers(brandId: number, title: string, body: string) {
  const named = await prisma.marketingBrandApprover.findMany({ where: { brandId }, select: { userId: true } });
  const users = named.length ? named.map(a => a.userId) : (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
  await deliver(users.map(userId => ({ userId, kind: "marketing_ads" as const, link: "/marketing?tab=ads", title: title.slice(0, 160), body }))).catch(e => console.error("[marketing ads alert]", e instanceof Error ? e.message : e));
}

/** Approved: make the ad in Google Ads. Without a connection it waits as approved, saying why. */
export async function makeAd(adId: number): Promise<{ ok: boolean; error?: string }> {
  const ad = await prisma.marketingAd.findUnique({ where: { id: adId }, include: { brand: { select: { name: true, adsCustomerId: true } } } });
  if (!ad || ad.status !== "approved") return { ok: false, error: "Only an approved ad can be made in Google" };
  if (!ad.brand.adsCustomerId) {
    await prisma.marketingAd.update({ where: { id: adId }, data: { lastError: "Waiting: add the brand's Google Ads account number on the Ads tab" } });
    return { ok: false, error: "The brand has no Google Ads account number yet" };
  }
  try {
    const ops = createOperations(ad.brand.adsCustomerId, { id: ad.id, brandName: ad.brand.name, name: ad.name, headlines: list(ad.headlines), descriptions: list(ad.descriptions), finalUrl: ad.finalUrl, keywords: list(ad.keywords), matchType: ad.matchType as AdInput["matchType"], dailyBudget: ad.dailyBudget, maxCpc: ad.maxCpc, campaignId: ad.campaignId });
    const ids = createdIds(await gads(ad.brand.adsCustomerId, "googleAds:mutate", { mutateOperations: ops }));
    await prisma.marketingAd.update({ where: { id: adId }, data: { status: "live", googleCampaign: ids.campaign, googleAdGroupAd: ids.adGroupAd, lastError: null } });
    await prisma.marketingAudit.create({ data: { action: "ad_live", userId: ad.approvedById, brandName: ad.brand.name, channel: "google_ads", title: ad.name, detail: "Made in Google Ads" } }).catch(() => {});
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await prisma.marketingAd.update({ where: { id: adId }, data: { status: "failed", lastError: msg } });
    return { ok: false, error: msg };
  }
}

/** A person pausing, restarting or ending an ad (approvers). Ending pauses its campaign for good. */
export async function changeAd(adId: number, action: "pause" | "resume" | "end", userId: number): Promise<{ error?: string }> {
  const ad = await prisma.marketingAd.findUnique({ where: { id: adId }, include: { brand: { select: { name: true, adsCustomerId: true } } } });
  if (!ad) return { error: "That ad has gone" };
  const cid = ad.brand.adsCustomerId;
  const inGoogle = !!(cid && ad.googleAdGroupAd);
  try {
    if (action === "pause") {
      if (ad.status !== "live") return { error: "Only a live ad can be paused" };
      if (inGoogle) await setStatus(cid!, "adGroupAds", ad.googleAdGroupAd!, "PAUSED");
      await prisma.marketingAd.update({ where: { id: adId }, data: { status: "paused", pausedReason: "Paused by hand", pausedAt: new Date() } });
    } else if (action === "resume") {
      if (ad.status !== "paused") return { error: "Only a paused ad can be restarted" };
      if (inGoogle) await setStatus(cid!, "adGroupAds", ad.googleAdGroupAd!, "ENABLED");
      await prisma.marketingAd.update({ where: { id: adId }, data: { status: "live", pausedReason: null, pausedAt: null } });
    } else {
      if (!["live", "paused", "approved", "failed"].includes(ad.status)) return { error: "That ad can't be ended" };
      if (cid && ad.googleCampaign) await setStatus(cid, "campaigns", ad.googleCampaign, "PAUSED");
      await prisma.marketingAd.update({ where: { id: adId }, data: { status: "ended", pausedReason: null } });
    }
    await prisma.marketingAudit.create({ data: { action: `ad_${action}`, userId, brandName: ad.brand.name, channel: "google_ads", title: ad.name } }).catch(() => {});
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

// ── The hourly check ─────────────────────────────────────────────────────────────────────────────
export type AdsRun = { brands: number; days: number; capPaused: number; resumed: number; cpcPaused: number; failed: string[] };

export async function runAds(now = new Date()): Promise<AdsRun> {
  const out: AdsRun = { brands: 0, days: 0, capPaused: 0, resumed: 0, cpcPaused: 0, failed: [] };
  const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { refreshEnc: true, adsAllowed: true } });
  if (!adsReady() || !g?.refreshEnc || !g.adsAllowed) return out;
  const today = ukYmd(now), month = ukMonth(now), yesterday = addDays(today, -1);
  const from = [addDays(today, -9), `${month}-01`].sort()[0];
  const brands = await prisma.marketingBrand.findMany({ where: { active: true, adsCustomerId: { not: null } }, select: { id: true, name: true, adsCustomerId: true, budgets: { where: { month }, select: { cap: true } } } });
  for (const b of brands) {
    const cid = b.adsCustomerId!;
    try {
      out.brands++;
      // The whole account's spend by day (ads made outside the Hub count against the cap too)
      const acct = dayRows(await query(cid, `SELECT segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM customer WHERE segments.date BETWEEN '${from}' AND '${today}'`) as never);
      for (const d of acct) await prisma.marketingAdSpend.upsert({ where: { brandId_day: { brandId: b.id, day: d.day } }, create: { brandId: b.id, day: d.day, cost: d.cost, clicks: d.clicks }, update: { cost: d.cost, clicks: d.clicks } });
      // Each Hub ad's figures by day
      const ads = await prisma.marketingAd.findMany({ where: { brandId: b.id, googleAdGroupAd: { not: null }, status: { in: ["live", "paused"] } }, select: { id: true, name: true, status: true, maxCpc: true, googleAdGroupAd: true } });
      if (ads.length) {
        const rows = await query(cid, `SELECT ad_group_ad.resource_name, segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM ad_group_ad WHERE segments.date BETWEEN '${addDays(today, -9)}' AND '${today}'`);
        for (const a of ads) {
          const mine = dayRows(rows.filter(r => (r.adGroupAd as { resourceName?: string } | undefined)?.resourceName === a.googleAdGroupAd) as never);
          for (const d of mine) { await prisma.marketingAdDay.upsert({ where: { adId_day: { adId: a.id, day: d.day } }, create: { adId: a.id, ...d }, update: { cost: d.cost, clicks: d.clicks, impressions: d.impressions, conversions: d.conversions } }); out.days++; }
          // Over its highest cost per click for 7 days running: pause it and say so
          if (a.status === "live") {
            const days = await prisma.marketingAdDay.findMany({ where: { adId: a.id, day: { gte: addDays(today, -8) } }, select: { day: true, cost: true, clicks: true } });
            const t = overTarget(days, a.maxCpc, yesterday);
            if (t.over) {
              await setStatus(cid, "adGroupAds", a.googleAdGroupAd!, "PAUSED");
              const why = `Cost per click over £${a.maxCpc.toFixed(2)} for 7 days (averaging £${t.avgCpc?.toFixed(2)})`;
              await prisma.marketingAd.update({ where: { id: a.id }, data: { status: "paused", pausedReason: why, pausedAt: now } });
              await tellApprovers(b.id, `Ad paused for ${b.name}: ${a.name}`, why);
              out.cpcPaused++;
            }
          }
        }
      }
      // The month's cap
      const cap = b.budgets.length ? b.budgets.reduce((n, x) => n + x.cap, 0) : null;
      const spent = (await prisma.marketingAdSpend.aggregate({ where: { brandId: b.id, day: { gte: `${month}-01`, lte: today } }, _sum: { cost: true } }))._sum.cost ?? 0;
      const state = capState(spent, cap);
      if (state.level === "over") {
        const live = await query(cid, "SELECT campaign.resource_name FROM campaign WHERE campaign.status = 'ENABLED'");
        let n = 0;
        for (const row of live) {
          const rn = (row.campaign as { resourceName?: string } | undefined)?.resourceName;
          if (!rn) continue;
          await setStatus(cid, "campaigns", rn, "PAUSED");
          await prisma.marketingCapPause.upsert({ where: { brandId_month_campaign: { brandId: b.id, month, campaign: rn } }, create: { brandId: b.id, month, campaign: rn }, update: { resumedAt: null } });
          n++;
        }
        if (n) { out.capPaused += n; await tellApprovers(b.id, `${b.name} ads paused: the ${month} cap is reached`, `£${state.spend.toFixed(2)} spent of £${cap!.toFixed(2)}. ${n} campaign${n === 1 ? "" : "s"} paused until next month, or until the cap is raised.`); }
      } else {
        // Switch back on what the cap paused, once it's a new month or the cap has been raised
        const held = await prisma.marketingCapPause.findMany({ where: { brandId: b.id, resumedAt: null } });
        for (const h of held) {
          await setStatus(cid, "campaigns", h.campaign, "ENABLED");
          await prisma.marketingCapPause.update({ where: { id: h.id }, data: { resumedAt: now } });
          out.resumed++;
        }
      }
      await prisma.marketingBrand.update({ where: { id: b.id }, data: { adsLastRunAt: now, adsLastError: null } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      out.failed.push(`${b.name}: ${msg}`);
      await prisma.marketingBrand.update({ where: { id: b.id }, data: { adsLastError: msg.slice(0, 500) } }).catch(() => {});
    }
  }
  return out;
}

// ── Spend against caps, and against Google's invoices (Sage) ─────────────────────────────────────
/** Each brand's spend this month against its cap, and its last three months against the invoices
 *  filed in the Hub from its Google supplier. */
export async function spendFor(brandIds: number[], now = new Date()) {
  const today = ukYmd(now), month = ukMonth(now);
  const months = [0, 1, 2].map(i => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7); });
  const brands = await prisma.marketingBrand.findMany({ where: { id: { in: brandIds } }, select: { id: true, adsCustomerId: true, adsSupplierId: true, adsBilling: true, budgets: { where: { month }, select: { cap: true } } } });
  const supplierUse = new Map<number, number>();
  for (const b of await prisma.marketingBrand.findMany({ where: { adsSupplierId: { not: null } }, select: { adsSupplierId: true } })) supplierUse.set(b.adsSupplierId!, (supplierUse.get(b.adsSupplierId!) ?? 0) + 1);
  const spend = await prisma.marketingAdSpend.findMany({ where: { brandId: { in: brandIds }, day: { gte: `${months[2]}-01` } }, select: { brandId: true, day: true, cost: true } });
  const out: Record<number, { cap: ReturnType<typeof capState>; months: (ReturnType<typeof sageMatch> & { month: string })[] }> = {};
  for (const b of brands) {
    const billing = (b.adsBilling === "receipts" ? "receipts" : "monthly") as Billing;
    const cap = b.budgets.length ? b.budgets.reduce((n, x) => n + x.cap, 0) : null;
    const inMonth = (m: string) => spend.filter(s => s.brandId === b.id && s.day.startsWith(m)).reduce((n, s) => n + s.cost, 0);
    let invoices: { month: string; net: number }[] = [];
    if (b.adsSupplierId) {
      const rows = await prisma.companyInvoice.findMany({
        where: { type: "purchase", supplierId: b.adsSupplierId, voidedAt: null, issueDate: { gte: new Date(`${months[2]}-01T00:00:00Z`) } },
        select: { kind: true, netAmount: true, issueDate: true, description: true, reference: true, notes: true, forWhat: true },
      });
      const shared = (supplierUse.get(b.adsSupplierId) ?? 0) > 1;
      invoices = rows
        .filter(r => r.issueDate && (!b.adsCustomerId || invoiceForAccount([r.description, r.reference, r.notes, r.forWhat].filter(Boolean).join(" "), b.adsCustomerId, shared)))
        .map(r => ({ month: invoiceMonth(ukYmd(r.issueDate!), billing), net: (r.kind === "credit" ? -1 : 1) * Math.abs(r.netAmount) }));
    }
    out[b.id] = {
      cap: capState(inMonth(month), cap),
      months: months.map(m => ({ month: m, ...sageMatch(inMonth(m), b.adsSupplierId ? invoices.filter(i => i.month === m).reduce((n, i) => n + i.net, 0) : 0, b.adsSupplierId ? monthSettled(m, today, billing) : false) })),
    };
  }
  return out;
}
