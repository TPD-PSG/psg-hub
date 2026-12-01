// Who a workshop emails when one of its builds is confirmed. PSG staff in the space see the list;
// admins change it (PUT { userIds }), picking from PSG's staff.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { spaceMember } from "@/lib/spaceBoard";
import { alertPeople } from "@/lib/confirmAlerts";

const view = async (entityId: number, admin: boolean) => ({
  people: await alertPeople(entityId),
  canChange: admin,
  options: admin ? await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }) : [],
});

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const m = await spaceMember((await params).slug);
  if ("error" in m) return m.error;
  if (!m.staff) return NextResponse.json({ error: "For PSG staff" }, { status: 403 });
  return NextResponse.json(await view(m.space.id, m.role === "admin"));
}

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const m = await spaceMember((await params).slug);
  if ("error" in m) return m.error;
  if (m.role !== "admin") return NextResponse.json({ error: "Only admins choose who's emailed" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const want: number[] = Array.isArray(b.userIds) ? [...new Set<number>(b.userIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))].slice(0, 20) : [];
  const ok = await prisma.user.findMany({ where: { id: { in: want }, role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true } });
  if (ok.length !== want.length) return NextResponse.json({ error: "Pick people from PSG's staff" }, { status: 400 });
  await prisma.entity.update({ where: { id: m.space.id }, data: { confirmAlertUserIds: want.length ? JSON.stringify(want) : null } });
  return NextResponse.json(await view(m.space.id, true));
}
