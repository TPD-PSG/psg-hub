// A workshop's staff profiles (TWS stage rework step 2). PSG staff in the space see the list and
// can add people; rates are only shown to and set by workshop managers and admins. Adding someone
// with an email gives them a basic Hub login (an invite; the link comes back to copy).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInSpace } from "@/lib/spaceAccess";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { profileFields } from "@/lib/staffing";
import { PROFILE_INCLUDE, profileOut, loginsFor, inviteProfile } from "@/lib/staffServer";

export const dynamic = "force-dynamic";

async function open(slug: string) {
  const s = await staffInSpace(slug);
  if ("error" in s) return s;
  if (s.space.kind === "rentals") return { error: NextResponse.json({ error: "Staff profiles are for workshop spaces" }, { status: 404 }) };
  return { ...s, rates: await isWorkshopManager(s.user.userId, s.user.role, s.space.id) };
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const o = await open((await params).slug);
  if ("error" in o) return o.error;
  const rows = await prisma.staffProfile.findMany({ where: { entityId: o.space.id }, include: PROFILE_INCLUDE, orderBy: [{ archived: "asc" }, { name: "asc" }] });
  const logins = await loginsFor(rows.map(r => r.email));
  return NextResponse.json({ space: o.space, canSeeRates: o.rates, profiles: rows.map(r => profileOut(r, o.rates, r.email ? logins.get(r.email) : undefined)) });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const o = await open((await params).slug);
  if ("error" in o) return o.error;
  const f = profileFields(await req.json().catch(() => ({})), true, o.rates);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (f.data.email && (await prisma.staffProfile.count({ where: { entityId: o.space.id, email: f.data.email as string } }))) return NextResponse.json({ error: "Someone here already has that email" }, { status: 409 });
  const p = await prisma.staffProfile.create({
    data: { ...(f.data as { name: string }), entityId: o.space.id, ...(f.availability?.length ? { availability: { create: f.availability } } : {}) },
    include: PROFILE_INCLUDE,
  });
  // Everyone with an email gets a basic login
  const invite = p.email ? await inviteProfile(p) : null;
  const fresh = (await prisma.staffProfile.findUnique({ where: { id: p.id }, include: PROFILE_INCLUDE }))!;
  const logins = await loginsFor([fresh.email]);
  return NextResponse.json({ profile: profileOut(fresh, o.rates, fresh.email ? logins.get(fresh.email) : undefined), invite: invite && "link" in invite ? invite : null }, { status: 201 });
}
