// Admin › TV screens (14 Dec 2026): every screen, and POST to set one up (it gets its secret link straight away).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminOnly, adminScreen, isOffice, newScreenToken, screenFields } from "@/lib/tvScreen";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const [screens, companies, people] = await Promise.all([
    prisma.tvScreen.findMany({ orderBy: [{ place: "asc" }, { name: "asc" }] }),
    prisma.entity.findMany({ where: { archived: false, hasSpace: true }, select: { id: true, name: true, shortName: true, color: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return NextResponse.json({ screens: screens.map(adminScreen), companies, people });
}

export async function POST(req: Request) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const f = screenFields(await req.json().catch(() => ({})));
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (!isOffice(f.data.place as string)) f.data.showMoney = false;
  const s = await prisma.tvScreen.create({ data: { ...(f.data as { name: string; place: string }), token: newScreenToken() } });
  return NextResponse.json({ screen: adminScreen(s) }, { status: 201 });
}
