// Skill ratings part B (7 Dec 2026): who can book someone below a shift's skill level (with a reason,
// logged). GET: anyone who can see crew sees the names; admins also get the people to choose from
// (staff with the Crew area). PUT { userIds }: admins only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import { saveSkillOverriders, skillOverriders } from "@/lib/skills";

async function crewStaff() {
  const people = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, name: true, email: true, role: true, permissions: true }, orderBy: { name: "asc" } });
  return people.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "crew", u.role)).map(u => ({ id: u.id, name: u.name || u.email }));
}

async function view(admin: boolean) {
  const ids = await skillOverriders();
  const named = (await prisma.user.findMany({ where: { id: { in: ids }, deactivatedAt: null }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } })).map(u => ({ id: u.id, name: u.name || u.email }));
  return admin ? { named, options: await crewStaff(), canEdit: true } : { named, canEdit: false };
}

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await view((session.user as { role?: string }).role === "admin"));
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Only admins choose who can book below a shift's level" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.userIds)) return NextResponse.json({ error: "Send a list of people" }, { status: 400 });
  const allowed = new Set((await crewStaff()).map(u => u.id));
  const ids = body.userIds.map(Number).filter((n: number) => Number.isInteger(n));
  if (ids.some((n: number) => !allowed.has(n))) return NextResponse.json({ error: "Only staff with the Crew area can be named" }, { status: 400 });
  await saveSkillOverriders(ids);
  return NextResponse.json(await view(true));
}
