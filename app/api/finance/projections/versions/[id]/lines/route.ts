// Finance › Projections stage 2 (13 Dec 2026): add a line to a version (typed, £0 every week to start).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { SECTIONS, dirOf, vatFor, type Section } from "@/lib/projectionsCore";
import { checkCode, checkPart } from "@/lib/projectionsLines";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const locked = await lockCheck((await ctx.params).id);
  if (locked) return locked;
  const id = Number((await ctx.params).id);
  const v = Number.isInteger(id) && id > 0 ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, weeks: true, projection: { select: { entityId: true } } } }) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (!SECTIONS.includes(b.section as Section)) return NextResponse.json({ error: "Choose a section" }, { status: 400 });
  const section = b.section as Section;
  const name = String(b.name ?? "").trim().slice(0, 80);
  if (!name) return NextResponse.json({ error: "Give the line a name" }, { status: 400 });
  const code = await checkCode(section, b.nominalCode, v.projection.entityId);
  if ("error" in code) return NextResponse.json(code, { status: 400 });
  const part = await checkPart(v.projection.entityId, b.partEntityId);
  if ("error" in part) return NextResponse.json(part, { status: 400 });
  const last = await prisma.projectionLine.aggregate({ where: { versionId: v.id }, _max: { sortOrder: true } });
  const line = await prisma.projectionLine.create({
    data: {
      versionId: v.id, section, dir: dirOf(section), nominalCode: code.code, name, partEntityId: part.part ?? v.projection.entityId,
      vat: typeof b.vat === "boolean" ? b.vat : vatFor(section, code.code), amounts: JSON.stringify(Array(v.weeks).fill(0)),
      sortOrder: (last._max.sortOrder ?? 0) + 1, note: String(b.note ?? "").trim().slice(0, 2000) || null,
    },
  });
  return NextResponse.json({ id: line.id });
}
