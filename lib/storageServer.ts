// Storage, stage 1 (9 Dec 2026): server helpers for the site map.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { AREAS_KEY, DEFAULT_AREAS, parseAreas, StorageInputError, type MapArea } from "@/lib/storageCore";

/** Staff with Storage may look (the proxy checks the module); only admins change the map. */
export async function storageViewer() {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Sign in first" }, { status: 401 }) } as const;
  const role = (session.user as { role?: string }).role ?? "member";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "Storage is for PSG staff" }, { status: 403 }) } as const;
  return { role, canEdit: role === "admin" } as const;
}

export async function storageAdmin() {
  const v = await storageViewer();
  if ("error" in v) return v;
  if (!v.canEdit) return { error: NextResponse.json({ error: "Only an admin can change the site map" }, { status: 403 }) } as const;
  return v;
}

export async function mapAreas(): Promise<MapArea[]> {
  const row = await prisma.setting.findUnique({ where: { key: AREAS_KEY } });
  if (!row) return DEFAULT_AREAS;
  try { return parseAreas(JSON.parse(row.value)); } catch { return DEFAULT_AREAS; }
}

export const SPACE_SELECT = {
  id: true, code: true, kind: true, x: true, y: true, turned: true, planned: true, outOfUse: true,
  outOfUseReason: true, notes: true, stackedOnId: true,
} as const;

export async function allSpaces() {
  return prisma.storageSpace.findMany({ select: SPACE_SELECT, orderBy: { code: "asc" } });
}

export function inputError(e: unknown) {
  if (e instanceof StorageInputError) return NextResponse.json({ error: e.message }, { status: 400 });
  if ((e as { code?: string })?.code === "P2002") return NextResponse.json({ error: "Another space already has that number" }, { status: 409 });
  throw e;
}
