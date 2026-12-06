// Marketing stage 2f (6 Dec 2026): online sales from a brand's Shopify shop. Off until the brand names
// its shop on the Ads tab and SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET (a Dev Dashboard app installed
// on that shop, with read_orders) are set in Railway. The Hub asks Shopify for a 24-hour token each
// run, so nobody types a token in. Read in the daily job: the last 7 days' orders (60 the first time),
// each traced to a Hub ad, post or campaign by the visit's tracking tags.
import { prisma } from "@/lib/prisma";
import { addDays, ukYmd } from "@/lib/marketingReportsCore";
import { ORDERS_QUERY, saleFrom, type ShopOrder } from "@/lib/marketingAdsCore";

const VERSION = () => (process.env.SHOPIFY_API_VERSION ?? "2026-10").trim();
export const shopReady = () => !!(process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET);

async function shopToken(domain: string): Promise<string> {
  const r = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.SHOPIFY_CLIENT_ID ?? "", client_secret: process.env.SHOPIFY_CLIENT_SECRET ?? "" }),
  });
  const x = await r.json().catch(() => ({}));
  if (!r.ok || !x.access_token) throw new Error(`Shopify sign-in: ${String(x.error_description ?? x.error ?? `${r.status} ${r.statusText}`).slice(0, 200)}`);
  return x.access_token;
}

export type ShopRun = { brands: number; sales: number; failed: string[] };

export async function runShops(now = new Date()): Promise<ShopRun> {
  const out: ShopRun = { brands: 0, sales: 0, failed: [] };
  if (!shopReady()) return out;
  const brands = await prisma.marketingBrand.findMany({ where: { active: true, shopDomain: { not: null } }, select: { id: true, name: true, shopDomain: true, shopLastRunAt: true } });
  for (const b of brands) {
    try {
      out.brands++;
      const token = await shopToken(b.shopDomain!);
      const since = addDays(ukYmd(now), b.shopLastRunAt ? -7 : -60);
      let after: string | null = null;
      for (let page = 0; page < 50; page++) {
        const r = await fetch(`https://${b.shopDomain}/admin/api/${VERSION()}/graphql.json`, {
          method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
          body: JSON.stringify({ query: ORDERS_QUERY, variables: { q: `created_at:>=${since}`, after } }),
        });
        const x = await r.json().catch(() => ({}));
        if (!r.ok || x.errors) throw new Error(`Shopify: ${JSON.stringify(x.errors ?? `${r.status} ${r.statusText}`).slice(0, 200)}`);
        const conn = x.data?.orders as { edges: { node: ShopOrder }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } | undefined;
        for (const { node } of conn?.edges ?? []) {
          const s = saleFrom(node, ukYmd);
          await prisma.marketingSale.upsert({ where: { brandId_orderId: { brandId: b.id, orderId: s.orderId } }, create: { brandId: b.id, ...s }, update: s });
          out.sales++;
        }
        if (!conn?.pageInfo.hasNextPage) break;
        after = conn.pageInfo.endCursor;
      }
      await prisma.marketingBrand.update({ where: { id: b.id }, data: { shopLastRunAt: now, shopLastError: null } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      out.failed.push(`${b.name}: ${msg}`);
      await prisma.marketingBrand.update({ where: { id: b.id }, data: { shopLastError: msg.slice(0, 500) } }).catch(() => {});
    }
  }
  return out;
}
