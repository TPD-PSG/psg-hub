// Marketing › Email: newsletter contacts (stage 3a). GET ?status=subscribed|waiting|unsubscribed|all
// &brandId=&q=: the list, with each brand's subscriber count and the clients to import from.
// POST: add someone in the Hub, with how and when they agreed (never someone who unsubscribed).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser, seesBrand } from "@/lib/marketing";
import { brandIdsOf, canReceive, contactInput } from "@/lib/marketingEmailCore";
import { newToken } from "@/lib/marketingEmail";

export const dynamic = "force-dynamic";
const SELECT = { id: true, email: true, name: true, organisation: true, brandIds: true, consentSource: true, consentNote: true, consentAt: true, confirmedAt: true, unsubscribedAt: true, createdAt: true } as const;

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const sp = req.nextUrl.searchParams;
  const status = sp.get("status") ?? "subscribed";
  const brandId = Number(sp.get("brandId")) || null;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const brands = await prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
  const seen = new Set(brands.map(b => b.id));
  const all = (await prisma.marketingContact.findMany({ where: { email: { not: { startsWith: "erased:" } } }, orderBy: { createdAt: "desc" }, select: SELECT }))
    .filter(c => m.limit === null || brandIdsOf(c.brandIds).some(id => seen.has(id)));
  const state = (c: (typeof all)[number]) => (c.unsubscribedAt ? "unsubscribed" : c.confirmedAt ? "subscribed" : "waiting");
  const shown = all
    .filter(c => status === "all" || state(c) === status)
    .filter(c => !brandId || brandIdsOf(c.brandIds).includes(brandId))
    .filter(c => !q || [c.email, c.name, c.organisation].some(x => x?.toLowerCase().includes(q)))
    .slice(0, 500)
    .map(c => ({ ...c, brandIds: brandIdsOf(c.brandIds), state: state(c) }));
  const counts = Object.fromEntries(brands.map(b => [b.id, all.filter(c => canReceive(c, b.id)).length]));
  const clients = await prisma.client.findMany({ where: { contacts: { some: { email: { not: null } } } }, orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { contacts: { where: { email: { not: null } } } } } } });
  return NextResponse.json({ contacts: shown, counts, brands, clients: clients.map(c => ({ id: c.id, name: c.name, withEmail: c._count.contacts })), waiting: all.filter(c => state(c) === "waiting").length, unsubscribed: all.filter(c => state(c) === "unsubscribed").length });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const r = contactInput(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  for (const id of r.contact.brandIds) if (!(await seesBrand(m, id)) || !(await prisma.marketingBrand.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Choose your own brands" }, { status: 400 });
  const had = await prisma.marketingContact.findUnique({ where: { email: r.contact.email } });
  if (had?.unsubscribedAt) return NextResponse.json({ error: `${r.contact.email} unsubscribed on ${had.unsubscribedAt.toLocaleDateString("en-GB")}. They can sign up again themselves on the website.` }, { status: 409 });
  const c = had
    ? await prisma.marketingContact.update({ where: { id: had.id }, data: { brandIds: JSON.stringify([...new Set([...brandIdsOf(had.brandIds), ...r.contact.brandIds])]), name: had.name ?? r.contact.name, organisation: had.organisation ?? r.contact.organisation }, select: SELECT })
    : await prisma.marketingContact.create({ data: { ...r.contact, brandIds: JSON.stringify(r.contact.brandIds), consentSource: "hub", confirmedAt: new Date(), token: newToken(), addedById: m.userId }, select: SELECT });
  return NextResponse.json({ ...c, brandIds: brandIdsOf(c.brandIds) }, { status: had ? 200 : 201 });
}
