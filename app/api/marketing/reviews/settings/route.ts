// A brand's Google Business Profile location (Marketing stage 3b, admins). POST: ask Google again for
// the locations the connected account manages. PUT { brandId, location }: choose (or clear) one.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { listLocations, type GbpLocation } from "@/lib/marketingGbp";
import { validLocation } from "@/lib/marketingGbpCore";

export const dynamic = "force-dynamic";

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  try { return NextResponse.json({ locations: await listLocations() }); }
  catch (e) { return NextResponse.json({ error: `Google: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
}

export async function PUT(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  if (b.location === null || b.location === "") {
    await prisma.marketingBrand.update({ where: { id: brandId }, data: { gbpLocation: null, gbpTitle: null, gbpReviewUrl: null, gbpLastError: null } });
    return NextResponse.json({ ok: true });
  }
  if (!validLocation(b.location)) return NextResponse.json({ error: "Choose one of the Google locations" }, { status: 400 });
  const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { gbpLocations: true } });
  let known: GbpLocation[] = [];
  try { known = JSON.parse(g?.gbpLocations ?? "[]"); } catch { /* none */ }
  const loc = known.find(l => l.name === b.location);
  if (!loc) return NextResponse.json({ error: "That location isn't one the connected Google account manages: press Find locations again" }, { status: 400 });
  const taken = await prisma.marketingBrand.findFirst({ where: { gbpLocation: loc.name, id: { not: brandId } }, select: { name: true } });
  if (taken) return NextResponse.json({ error: `${taken.name} already uses that location` }, { status: 409 });
  await prisma.marketingBrand.update({ where: { id: brandId }, data: { gbpLocation: loc.name, gbpTitle: loc.title, gbpReviewUrl: loc.reviewUrl, gbpLastError: null } });
  return NextResponse.json({ ok: true });
}
