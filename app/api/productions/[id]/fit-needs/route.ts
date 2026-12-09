// Venue fit check part 1 (9 Dec 2026): a show's tour needs. GET: anyone who can open the production.
// PUT: PSG staff (admin or member) who can open it; saving replaces every need.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { NEED_FIELDS, NeedsInputError, parseNeeds } from "@/lib/fitCheckCore";

const SELECT = Object.fromEntries([...NEED_FIELDS.map(f => [f.key, true]), ["notes", true], ["updatedAt", true]]);

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const needs = await prisma.productionFitNeeds.findUnique({ where: { productionId: Number(id) }, select: SELECT });
  return NextResponse.json({ needs, canEdit: access.role === "admin" || access.role === "member" });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "Only PSG staff can change the tour needs" }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  let data: Record<string, unknown>;
  try { data = parseNeeds(body as Record<string, unknown>); } catch (e) {
    if (e instanceof NeedsInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const productionId = Number(id);
  const needs = await prisma.productionFitNeeds.upsert({
    where: { productionId },
    create: { productionId, ...data, updatedById: access.userId },
    update: { ...data, updatedById: access.userId },
    select: SELECT,
  });
  return NextResponse.json({ needs, canEdit: true });
}
