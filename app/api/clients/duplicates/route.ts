// Look-alike clients (13 Dec 2026), admins only. GET lists the pairs; POST { aId, bId } says they're
// different companies, so the pair stops showing.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientStaff } from "@/lib/clientAccess";
import { duplicateCandidates } from "@/lib/clientMerge";

export const dynamic = "force-dynamic";

async function admin() {
  const a = await clientStaff();
  if ("error" in a) return a;
  if (a.role !== "admin") return { error: NextResponse.json({ error: "Only admins can merge clients" }, { status: 403 }) } as const;
  return a;
}

export async function GET() {
  const a = await admin();
  if ("error" in a) return a.error;
  const pairs = await duplicateCandidates();
  return NextResponse.json({ pairs: pairs.slice(0, 300).map(p => ({ why: p.why, a: { id: p.a.id, name: p.a.name, accountRef: p.a.accountRef, companyNumber: p.a.companyNumber, archived: !!p.a.archivedAt }, b: { id: p.b.id, name: p.b.name, accountRef: p.b.accountRef, companyNumber: p.b.companyNumber, archived: !!p.b.archivedAt } })), total: pairs.length });
}

export async function POST(req: Request) {
  const a = await admin();
  if ("error" in a) return a.error;
  const body = await req.json().catch(() => ({}));
  const x = Number(body.aId), y = Number(body.bId);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x === y || x <= 0 || y <= 0) return NextResponse.json({ error: "Pick two different clients" }, { status: 400 });
  const [aId, bId] = x < y ? [x, y] : [y, x];
  await prisma.clientNotDuplicate.upsert({ where: { aId_bId: { aId, bId } }, create: { aId, bId, byId: a.userId }, update: {} });
  return NextResponse.json({ ok: true });
}
