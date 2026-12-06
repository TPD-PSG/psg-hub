// A brand's Google Ads settings (Marketing stage 2f, admins): its Google Ads account number, the
// supplier Google's invoices are filed under in the Hub, and how Google bills (a monthly invoice for
// the month before, or card receipts as charged), and its Shopify shop for online sales.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, marketingUser } from "@/lib/marketing";
import { customerId, shopDomain } from "@/lib/marketingAdsCore";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  const cid = b.customerId ? customerId(b.customerId) : null;
  if (b.customerId && !cid) return NextResponse.json({ error: "A Google Ads account number has 10 digits, like 123-456-7890" }, { status: 400 });
  const supplierId = Number(b.supplierId) || null;
  if (supplierId && !(await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } }))) return NextResponse.json({ error: "That supplier isn't in the Hub" }, { status: 400 });
  const billing = b.billing === "receipts" ? "receipts" : "monthly";
  const shop = b.shopDomain ? shopDomain(b.shopDomain) : null;
  if (b.shopDomain && !shop) return NextResponse.json({ error: "A Shopify shop address looks like your-shop.myshopify.com" }, { status: 400 });
  const brand = await prisma.marketingBrand.update({ where: { id: brandId }, data: { adsCustomerId: cid, adsSupplierId: supplierId, adsBilling: billing, shopDomain: shop }, select: { id: true, adsCustomerId: true, adsSupplierId: true, adsBilling: true, shopDomain: true } });
  return NextResponse.json(brand);
}
