// Admin › Audit log (14 Dec 2026): changes (?view=changes, the default) or everyone's sign-ins (?view=sign-ins).
// Filters: area, person (byId / userId), q (words in what or who), before (id, for "Show older"). Admins only.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const PAGE = 100;

export async function GET(req: NextRequest) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const before = Number(q.get("before")) || null;
  const person = Number(q.get("person")) || null;
  const words = (q.get("q") ?? "").trim().slice(0, 100);

  if (q.get("view") === "sign-ins") {
    const okOnly = q.get("failed") === "1" ? { ok: false } : {};
    const rows = await prisma.userSignIn.findMany({
      where: { ...(before ? { id: { lt: before } } : {}), ...(person ? { userId: person } : {}), ...okOnly },
      orderBy: { id: "desc" }, take: PAGE + 1,
    });
    const users = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map(r => r.userId))] } }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name || u.email]));
    return NextResponse.json({ rows: rows.slice(0, PAGE).map(r => ({ ...r, who: users.get(r.userId) ?? `#${r.userId}` })), more: rows.length > PAGE });
  }

  const area = q.get("area");
  const rows = await prisma.auditEntry.findMany({
    where: {
      ...(before ? { id: { lt: before } } : {}),
      ...(area ? { area } : {}),
      ...(person ? { byId: person } : {}),
      ...(words ? { OR: [{ label: { contains: words } }, { detail: { contains: words } }, { byName: { contains: words } }, { action: { contains: words } }] } : {}),
    },
    orderBy: { id: "desc" }, take: PAGE + 1,
  });
  const people = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } });
  return NextResponse.json({ rows: rows.slice(0, PAGE), more: rows.length > PAGE, people: people.map(p => ({ id: p.id, name: p.name || p.email })) });
}
