// Storage, stage 1 (9 Dec 2026): the building, planned area and labels behind the spaces (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { inputError, storageAdmin } from "@/lib/storageServer";
import { AREAS_KEY, parseAreas } from "@/lib/storageCore";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  const body = (await req.json().catch(() => ({}))) as { areas?: unknown };
  try {
    const areas = parseAreas(body.areas);
    await prisma.setting.upsert({ where: { key: AREAS_KEY }, create: { key: AREAS_KEY, value: JSON.stringify(areas) }, update: { value: JSON.stringify(areas) } });
    return NextResponse.json({ areas });
  } catch (e) { return inputError(e); }
}
