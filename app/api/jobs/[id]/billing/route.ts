// A TWS build's invoicing (12 Dec 2026): how it's billed (staged, upfront or after) and its payments.
// GET for people who see money or manage the workshop; PUT (save), POST (flag them all to Finance) and
// DELETE (take the flags back) for workshop managers only.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { denyOutOfScope } from "@/lib/companyScope";
import { billingAccess, billingView, flagAll, paymentsFrom, savePayments, withdrawAll } from "@/lib/twsBilling";

export const dynamic = "force-dynamic";

async function open(id: string) {
  const outOfScope = await denyOutOfScope("job", id);
  if (outOfScope) return { error: outOfScope };
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  const jobId = parseInt(id);
  const job = Number.isInteger(jobId) ? await prisma.job.findUnique({ where: { id: jobId }, select: { id: true, jobType: true, entityId: true } }) : null;
  if (!job || job.jobType !== "workshop") return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const access = await billingAccess(Number(u.id), u.role, u.permissions, job.entityId);
  if (!access.see) return { error: NextResponse.json({ error: "Only people who see a build's money can see its invoicing" }, { status: 403 }) };
  return { jobId, userId: Number(u.id), ...access };
}
const managersOnly = () => NextResponse.json({ error: "Only workshop managers can change or flag a build's invoicing" }, { status: 403 });
const view = async (o: { jobId: number; manage: boolean }) => NextResponse.json({ ...(await billingView(o.jobId)), canManage: o.manage });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  return view(o);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  if (!o.manage) return managersOnly();
  const b = await req.json().catch(() => ({}));
  const list = paymentsFrom(b.payments);
  if ("error" in list) return NextResponse.json({ error: list.error }, { status: 400 });
  const r = await savePayments(o.jobId, b.billing, list);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  return view(o);
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  if (!o.manage) return managersOnly();
  const r = await flagAll(o.jobId, o.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  return view(o);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  if (!o.manage) return managersOnly();
  await withdrawAll(o.jobId);
  return view(o);
}
