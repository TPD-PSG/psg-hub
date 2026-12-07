// Replacing TeamTrack, stage 1b (7 Dec 2026): the Finance people (besides directors) who can see crew
// private details. GET: anyone in the Crew area sees who they are; admins also get the people to choose
// from. PUT { userIds }: admins only, and only people who have Finance.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { financePeople } from "@/lib/purchaseApproval";
import { namedViewers, saveNamedViewers } from "@/lib/crewPrivate";

async function view(admin: boolean) {
  const ids = await namedViewers();
  const named = await prisma.user.findMany({ where: { id: { in: ids }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  if (!admin) return { named, canEdit: false };
  const fin = await financePeople();
  const options = await prisma.user.findMany({ where: { id: { in: fin }, role: { not: "admin" } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return { named, options, canEdit: true };
}

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await view((session.user as { role?: string }).role === "admin"));
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Only admins choose who sees private details" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.userIds)) return NextResponse.json({ error: "Send a list of people" }, { status: 400 });
  const fin = new Set(await financePeople());
  const ids = body.userIds.map(Number).filter((n: number) => Number.isInteger(n));
  if (ids.some((n: number) => !fin.has(n))) return NextResponse.json({ error: "Only people with Finance can be named" }, { status: 400 });
  await saveNamedViewers(ids);
  return NextResponse.json(await view(true));
}
