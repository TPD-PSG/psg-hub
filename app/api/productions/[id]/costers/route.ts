// A production's staffing costers (3 Dec 2026). GET lists them, with the PSG people who can be
// asked to sign one off. POST makes one: { name, from: "template" | "blank", start?, count? } or
// { name, copyOf: <coster id> } to start from another.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { productionCrewStaff, parseContent, loadSetup } from "@/lib/staffingCosterServer";
import { starterContent, copyContent, costerTotals } from "@/lib/staffingCoster";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const pid = Number((await params).id);
  const a = await productionCrewStaff(pid);
  if ("error" in a) return a.error;
  const rows = await prisma.staffingCoster.findMany({ where: { productionId: pid }, orderBy: { createdAt: "asc" }, include: { createdBy: { select: { name: true } } } });
  const approvers = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return NextResponse.json({
    costers: rows.map(c => { const content = parseContent(c.content); const t = costerTotals(content); return {
      id: c.id, name: c.name, status: c.status, route: c.route, total: t.total, days: t.days, people: content.rows.length, decidedAt: c.decidedAt, decidedBy: c.decidedBy, sentAt: c.sentAt, createdBy: c.createdBy?.name ?? null, updatedAt: c.updatedAt,
    }; }),
    approvers,
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const pid = Number((await params).id);
  const a = await productionCrewStaff(pid);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : null;
  if (!name) return NextResponse.json({ error: "Give the coster a name, e.g. Get-in, or Week 1" }, { status: 400 });
  let content;
  if (b.copyOf != null) {
    const from = await prisma.staffingCoster.findFirst({ where: { id: Number(b.copyOf) || 0, productionId: pid } });
    if (!from) return NextResponse.json({ error: "Pick a coster on this production to copy" }, { status: 400 });
    content = copyContent(parseContent(from.content));
  } else {
    const prod = await prisma.production.findUnique({ where: { id: pid }, select: { startDate: true } });
    const start = typeof b.start === "string" && b.start ? b.start : prod?.startDate ? prod.startDate.toISOString().slice(0, 10) : null;
    content = starterContent({ template: b.from !== "blank", start, count: Number(b.count) || 8, setup: b.from === "blank" ? null : (await loadSetup()).setup });
  }
  const c = await prisma.staffingCoster.create({ data: { productionId: pid, name, content: JSON.stringify(content), createdById: a.userId } });
  return NextResponse.json({ id: c.id }, { status: 201 });
}
