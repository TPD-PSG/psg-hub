// Change or remove a staff profile. Rates only by workshop managers and admins. Someone booked on
// a build is archived rather than deleted, so the build keeps its record.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { profileFields } from "@/lib/staffing";
import { staffForWorkshop, PROFILE_INCLUDE, profileOut, loginsFor, inviteProfile } from "@/lib/staffServer";
import { removeFile } from "@/lib/storage";

const load = (id: string) => (/^\d+$/.test(id) ? prisma.staffProfile.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true, email: true, photoKey: true } }) : null);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(p.entityId);
  if ("error" in who) return who.error;
  const f = profileFields(await req.json().catch(() => ({})), false, who.rates);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (f.data.email && f.data.email !== p.email && (await prisma.staffProfile.count({ where: { entityId: p.entityId, email: f.data.email as string, id: { not: p.id } } }))) return NextResponse.json({ error: "Someone here already has that email" }, { status: 409 });
  await prisma.staffProfile.update({ where: { id: p.id }, data: f.data });
  if (f.availability) {
    await prisma.staffAvailability.deleteMany({ where: { profileId: p.id } });
    if (f.availability.length) await prisma.staffAvailability.createMany({ data: f.availability.map(a => ({ ...a, profileId: p.id })) });
  }
  let fresh = (await prisma.staffProfile.findUnique({ where: { id: p.id }, include: PROFILE_INCLUDE }))!;
  let logins = await loginsFor([fresh.email]);
  // An email added (or changed) for someone with no login or invite yet: invite them, as when they're added
  let invite: { link: string; emailed: boolean } | null = null;
  if (fresh.email && fresh.email !== p.email && !fresh.archived && !logins.get(fresh.email)) {
    const r = await inviteProfile(fresh);
    if (r.link) {
      invite = { link: r.link, emailed: !!r.emailed };
      fresh = (await prisma.staffProfile.findUnique({ where: { id: p.id }, include: PROFILE_INCLUDE }))!;
      logins = await loginsFor([fresh.email]);
    }
  }
  return NextResponse.json({ ...profileOut(fresh, who.rates, fresh.email ? logins.get(fresh.email) : undefined), invite });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(p.entityId);
  if ("error" in who) return who.error;
  if (await prisma.buildStaff.count({ where: { profileId: p.id } })) {
    await prisma.staffProfile.update({ where: { id: p.id }, data: { archived: true } });
    return NextResponse.json({ archived: true });
  }
  await prisma.staffProfile.delete({ where: { id: p.id } });
  if (p.photoKey) await removeFile(p.photoKey).catch(() => {});
  return NextResponse.json({ deleted: true });
}
