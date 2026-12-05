// One person's holiday set-up (resource planning, Dec 2026), admins only: their days a year (blank =
// the Hub's default) and who approves their leave (blank = the admins).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { STAFF_WHERE } from "@/lib/leaveServer";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  if (s.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const id = parseInt((await params).id);
  const u = Number.isInteger(id) ? await prisma.user.findFirst({ where: { id, ...STAFF_WHERE }, select: { id: true } }) : null;
  if (!u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const data: { leaveAllowance?: number | null; leaveApproverId?: number | null } = {};
  if (b.allowance !== undefined) {
    if (b.allowance === null || b.allowance === "") data.leaveAllowance = null;
    else {
      const a = Number(b.allowance);
      if (!isFinite(a) || a < 0 || a > 100 || (a * 2) % 1 !== 0) return NextResponse.json({ error: "Days a year are whole or half days, up to 100" }, { status: 400 });
      data.leaveAllowance = a;
    }
  }
  if (b.approverId !== undefined) {
    if (b.approverId === null || b.approverId === "") data.leaveApproverId = null;
    else {
      const aid = Number(b.approverId);
      if (!Number.isInteger(aid)) return NextResponse.json({ error: "Pick someone on the PSG staff" }, { status: 400 });
      if (aid === id) return NextResponse.json({ error: "Someone can't approve their own leave" }, { status: 400 });
      if (!(await prisma.user.findFirst({ where: { id: aid, ...STAFF_WHERE }, select: { id: true } }))) return NextResponse.json({ error: "Pick someone on the PSG staff" }, { status: 400 });
      data.leaveApproverId = aid;
    }
  }
  const out = await prisma.user.update({ where: { id }, data, select: { id: true, leaveAllowance: true, leaveApproverId: true } });
  return NextResponse.json(out);
}
