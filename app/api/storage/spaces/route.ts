// Storage, stage 1 (9 Dec 2026): every space with the map areas; admins add spaces (or the starting yard).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { allSpaces, inputError, mapAreas, PLAN_SELECT, SPACE_SELECT, storageAdmin, storageViewer } from "@/lib/storageServer";
import { clampPos, KINDS, MAP_W, nextCode, parseSpace, startingYard } from "@/lib/storageCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const [spaces, areas, plans] = await Promise.all([allSpaces(), mapAreas(), prisma.storageMapPlan.findMany({ select: PLAN_SELECT })]);
  return NextResponse.json({ spaces, areas, plans, canEdit: v.canEdit });
}

export async function POST(req: NextRequest) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // The 7 containers to drag into place, only on an empty map
  if (body.startingYard === true) {
    if (await prisma.storageSpace.count()) return NextResponse.json({ error: "The map already has spaces" }, { status: 409 });
    await prisma.storageSpace.createMany({ data: startingYard() });
    return NextResponse.json({ spaces: await allSpaces() }, { status: 201 });
  }
  try {
    const f = parseSpace(body, true);
    const kind = f.kind!;
    const taken = (await prisma.storageSpace.findMany({ select: { code: true } })).map(s => s.code);
    const code = f.code ?? nextCode(kind, !!f.planned, taken);
    // New ones land in the yard (containers) or the building (inside), unless placed
    const start = KINDS[kind].inside ? { x: 60, y: 90 } : f.planned ? { x: 790, y: 120 } : { x: Math.round(MAP_W / 2) - 100, y: 360 };
    const pos = clampPos(f.x ?? start.x, f.y ?? start.y, { kind, turned: f.turned });
    const space = await prisma.storageSpace.create({
      data: { code, kind, ...pos, turned: !!f.turned && !KINDS[kind].inside, planned: !!f.planned, outOfUse: !!f.outOfUse, outOfUseReason: f.outOfUse ? f.outOfUseReason ?? null : null, notes: f.notes ?? null },
      select: SPACE_SELECT,
    });
    return NextResponse.json(space, { status: 201 });
  } catch (e) { return inputError(e); }
}
