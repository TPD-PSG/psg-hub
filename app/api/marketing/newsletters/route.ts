// Marketing › Email: newsletters (stage 3a). GET: the brands this person can see, their newsletters
// newest first, and how many people each would go to now. POST { brandId, subject, body }: a draft.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser, seesBrand } from "@/lib/marketing";
import { NEWSLETTER_SELECT, recipientsFor } from "@/lib/marketingEmail";
import { newsletterInput } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";


export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const brands = await prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true } });
  const ids = brands.map(b => b.id);
  const newsletters = await prisma.marketingNewsletter.findMany({ where: { brandId: { in: ids } }, orderBy: { createdAt: "desc" }, take: 100, select: NEWSLETTER_SELECT });
  const out = [];
  for (const b of brands) out.push({ ...b, listSize: (await recipientsFor(b.id)).length, approves: await approvesBrand(m, b.id) });
  return NextResponse.json({ brands: out, newsletters, admin: m.admin });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Choose one of your brands" }, { status: 400 });
  const r = newsletterInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const n = await prisma.marketingNewsletter.create({ data: { ...r, brandId, createdById: m.userId }, select: NEWSLETTER_SELECT });
  return NextResponse.json(n, { status: 201 });
}
