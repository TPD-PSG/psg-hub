// "Update now" for Google Ads (Marketing stage 2f, admins): read spend and results, and apply the cap
// and cost-per-click rules, straight away instead of waiting for the hourly check; and Shopify sales.
import { NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { runAds } from "@/lib/marketingAds";
import { runShops } from "@/lib/marketingShop";

export const dynamic = "force-dynamic";

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  const ads = await runAds();
  const shops = await runShops();
  return NextResponse.json({ ...ads, shops: shops.brands, sales: shops.sales, failed: [...ads.failed, ...shops.failed] });
}
