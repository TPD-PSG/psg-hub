// Marketing › Competitors, PR & bids: the media list (stage 3d-2). GET: journalists, with which
// brands' releases each gets (people limited to some companies see only those brands' journalists).
// POST: add one, with a note of why they'd want our releases.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser } from "@/lib/marketing";
import { mediaInput } from "@/lib/marketingPressCore";
import { mediaList, mediaToken } from "@/lib/marketingPress";

export const dynamic = "force-dynamic";
/** The unsubscribe token stays on the server. */
const hideToken = <T extends { token: string }>(x: T): Omit<T, "token"> => { const o: Partial<T> = { ...x }; delete o.token; return o as Omit<T, "token">; };

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const brands = await prisma.marketingBrand.findMany({ where: brandWhere(m), select: { id: true } });
  const mine = new Set(brands.map(b => b.id));
  const all = await mediaList();
  return NextResponse.json(all.filter(x => m.limit === null || x.brandIds.some(b => mine.has(b))).map(hideToken));
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const r = mediaInput(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (await prisma.marketingMediaContact.findUnique({ where: { email: r.email }, select: { id: true } })) return NextResponse.json({ error: `${r.email} is already on the media list` }, { status: 409 });
  const c = await prisma.marketingMediaContact.create({ data: { ...r, brandIds: JSON.stringify(r.brandIds), token: mediaToken(), addedById: m.userId } });
  return NextResponse.json({ ...hideToken(c), brandIds: r.brandIds }, { status: 201 });
}
