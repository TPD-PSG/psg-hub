// Storage, stage 1 (9 Dec 2026): server helpers for the site map.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { dayOf, FIRM, SOFT, spaceBookingState } from "@/lib/storageBookingCore";
import { canDeleteStorageItems } from "@/lib/permissions";
import { AREAS_KEY, DEFAULT_AREAS, parseAreas, StorageInputError, type MapArea } from "@/lib/storageCore";

/** Staff with Storage may look (the proxy checks the module); only admins change the map. */
export async function storageViewer() {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Sign in first" }, { status: 401 }) } as const;
  const role = (session.user as { role?: string }).role ?? "member";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "Storage is for PSG staff" }, { status: 403 }) } as const;
  const perms = (session.user as { permissions?: string | null }).permissions;
  return { role, canEdit: role === "admin", canDelete: canDeleteStorageItems(role, perms), name: session.user?.name ?? null, userId: Number((session.user as { id?: string }).id) || null } as const;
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

/** A ground plan behind a map area (10 Dec 2026). */
export const PLAN_SELECT = { id: true, areaId: true, name: true, width: true, height: true, opacity: true, updatedAt: true } as const;

export const SPACE_SELECT = {
  id: true, code: true, kind: true, x: true, y: true, turned: true, planned: true, outOfUse: true,
  outOfUseReason: true, notes: true, stackedOnId: true,
} as const;

export async function allSpaces() {
  const [spaces, links] = await Promise.all([
    prisma.storageSpace.findMany({ select: SPACE_SELECT, orderBy: { code: "asc" } }),
    // Stage 2: bookings still on (not cancelled or ended) decide what each space shows today
    prisma.storageBookingSpace.findMany({
      where: { booking: { status: { in: [...FIRM, ...SOFT] } } },
      select: { spaceId: true, booking: { select: { id: true, number: true, status: true, startDate: true, endDate: true, client: { select: { name: true } }, contactName: true } } },
    }),
  ]);
  const today = new Date();
  return spaces.map(s => {
    const mine = links.filter(l => l.spaceId === s.id).map(l => l.booking);
    const state = spaceBookingState(mine, today);
    if (!state) return { ...s, booking: null };
    // The booking that decided it: live first, then firm, then the earliest pencil
    const rank = (b: (typeof mine)[number]) => (b.status === "live" || b.status === "ending" ? 0 : FIRM.includes(b.status) ? 1 : 2);
    const b = mine.filter(x => !x.endDate || dayOf(x.endDate) >= dayOf(today)).sort((a, z) => rank(a) - rank(z) || +a.startDate - +z.startDate)[0];
    return { ...s, booking: { id: b.id, number: b.number, who: b.client?.name ?? b.contactName ?? null, state } };
  });
}

export function inputError(e: unknown) {
  if (e instanceof StorageInputError) return NextResponse.json({ error: e.message }, { status: 400 });
  if ((e as { code?: string })?.code === "P2002") return NextResponse.json({ error: "Another space already has that number" }, { status: 409 });
  throw e;
}
