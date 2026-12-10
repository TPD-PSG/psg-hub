// Group H&S stage 5 (10 Dec 2026): the due list (board 6), and setting up a new site check.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checksPage } from "@/lib/hsChecks";
import { readCheckInput } from "@/lib/hsChecksCore";
import { canEdit, hsAccess } from "@/lib/hsRa";
import { hsLimit, hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await checksPage(me.userId, me.role, await hsLimit(me)));
}

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const company = await prisma.hsCompany.findUnique({ where: { id: Number(b.companyId) || 0 }, select: { id: true, name: true } });
  if (!company) return NextResponse.json({ error: "Pick the company" }, { status: 400 });
  if (!canEdit(await hsAccess(me.userId, me.role), company.id)) return NextResponse.json({ error: `Only admins and the H&S leads set up ${company.name}'s checks` }, { status: 403 });
  const v = readCheckInput(b);
  if ("error" in v) return NextResponse.json(v, { status: 400 });
  const ownerId = Number(b.ownerId) || null;
  if (ownerId && !(await prisma.user.findFirst({ where: { id: ownerId, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return NextResponse.json({ error: "Pick a member of staff for who it's down to" }, { status: 400 });
  const c = await prisma.hsCheck.create({ data: { companyId: company.id, ...v, items: JSON.stringify(v.items), ownerId } });
  return NextResponse.json({ id: c.id }, { status: 201 });
}
