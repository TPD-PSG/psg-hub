// Recruitment stage 5 (10 Dec 2026): a new starter's payroll details, for Finance to add to Sage.
// Finance (full) and admins only; every look is logged on the applicant. POST marks them added.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { payrollDetails, payrollDone } from "@/lib/recruitmentOffers";

type Ctx = { params: Promise<{ id: string }> };

async function viewer() {
  const s = await auth();
  const id = Number((s?.user as { id?: string } | undefined)?.id ?? 0);
  return id ? prisma.user.findUnique({ where: { id }, select: { id: true, role: true, permissions: true, deactivatedAt: true } }) : null;
}

export async function GET(_req: Request, { params }: Ctx) {
  const u = await viewer();
  if (!u || u.deactivatedAt) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const p = await payrollDetails({ userId: u.id, role: u.role, permissions: u.permissions }, Number((await params).id));
  if (p === "forbidden") return NextResponse.json({ error: "Finance only" }, { status: 403 });
  return p ? NextResponse.json(p, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(_req: Request, { params }: Ctx) {
  const u = await viewer();
  if (!u || u.deactivatedAt) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const r = await payrollDone({ userId: u.id, role: u.role, permissions: u.permissions }, Number((await params).id));
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
