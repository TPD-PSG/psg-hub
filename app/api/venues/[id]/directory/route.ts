// The shared venue directory for one venue (6 Dec 2026): drop-off, stage, flying, backstage, dressing rooms,
// safety and sustainability. Anyone who can see venues reads it; PSG staff edit it directly (Toby's rule).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/spaceStaffPage";
import { touchVenue } from "@/lib/night-run-sync";
import { DirectoryInputError, parseRooms, parseSection, readChecked, sectionOf } from "@/lib/venueDirectoryCore";
import { readCheckList } from "@/lib/venueSizesCore";
import { withoutSection } from "@/lib/venueSizes";
import { keepSources, readSources } from "@/lib/venueDocReadCore";

export const dynamic = "force-dynamic";

const SELECT = {
  id: true, aliases: true, operator: true, country: true, techSpecDate: true, checkedAt: true, sizesToCheck: true, aiFieldSources: true,
  dropOff: true, detail: true,
  dressingRooms: { orderBy: [{ position: "asc" as const }, { id: "asc" as const }] },
};

async function load(id: number, canEdit: boolean) {
  const v = await prisma.venue.findUnique({ where: { id }, select: SELECT });
  if (!v) return null;
  const { sizesToCheck, aiFieldSources, ...rest } = v;
  // Which file each AI-filled cell came from ("dropOff.dockHeightMm" → { docId, name, modified }), for files still there
  const all = readSources(aiFieldSources);
  const ids = [...new Set(Object.values(all).map(x => x.docId))];
  const there = new Set(ids.length ? (await prisma.venueDocument.findMany({ where: { venueId: id, id: { in: ids } }, select: { id: true } })).map(x => x.id) : []);
  const sources = Object.fromEntries(Object.entries(all).filter(([, x]) => there.has(x.docId)));
  return { ...rest, checkedAt: readChecked(v.checkedAt), toCheck: readCheckList(sizesToCheck), sources, canEdit };
}

const roleOf = (session: { user?: unknown } | null) => (session?.user as { role?: string } | undefined)?.role;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const out = Number.isInteger(id) ? await load(id, isStaffRole(roleOf(session))) : null;
  return out ? NextResponse.json(out) : NextResponse.json({ error: "Venue not found" }, { status: 404 });
}

/** Save one section: { section, values } or { section: "rooms", rooms: [...] }. Saving marks the section checked today. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaffRole(roleOf(session))) return NextResponse.json({ error: "Only PSG staff can change the venue directory" }, { status: 403 });
  const id = Number((await params).id);
  const venue = Number.isInteger(id) ? await prisma.venue.findUnique({ where: { id }, select: { id: true, checkedAt: true, sizesToCheck: true, aiFieldSources: true, aliases: true, operator: true, country: true, techSpecDate: true, dropOff: true, detail: true } }) : null;
  if (!venue) return NextResponse.json({ error: "Venue not found" }, { status: 404 });

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the section to save" }, { status: 400 });
  const key = typeof body.section === "string" ? body.section : "";
  const checked = { ...readChecked(venue.checkedAt), [key]: new Date().toISOString() };

  try {
    // "Still right" (14 Dec 2026): marks the section checked today without changing anything in it
    if (body.confirm === true) {
      if (key !== "rooms" && !sectionOf(key)) return NextResponse.json({ error: "Unknown section" }, { status: 400 });
      await prisma.venue.update({ where: { id }, data: { checkedAt: JSON.stringify(checked) } });
      return NextResponse.json(await load(id, true));
    }
    if (key === "rooms") {
      const rooms = parseRooms(body.rooms);
      await prisma.$transaction([
        prisma.venueDressingRoom.deleteMany({ where: { venueId: id } }),
        prisma.venueDressingRoom.createMany({ data: rooms.map((r, i) => ({ ...r, venueId: id, position: i })) }),
        prisma.venue.update({ where: { id }, data: { checkedAt: JSON.stringify(checked) } }),
      ]);
    } else {
      const section = sectionOf(key);
      if (!section) return NextResponse.json({ error: "Unknown section" }, { status: 400 });
      const raw = body.values;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "Send the section's values" }, { status: 400 });
      const data = parseSection(key, raw as Record<string, unknown>);
      // Cells typed over lose their "from this file" mark
      const before = (section.table === "venue" ? venue : section.table === "dropOff" ? venue.dropOff : venue.detail) as Record<string, unknown> | null;
      const sources = venue.aiFieldSources ? JSON.stringify(keepSources(readSources(venue.aiFieldSources), section.table, before ?? {}, data)) : undefined;
      if (section.table === "venue") {
        await prisma.venue.update({ where: { id }, data: { ...data, checkedAt: JSON.stringify(checked), ...(sources !== undefined ? { aiFieldSources: sources } : {}) } });
      } else {
        if (section.table === "dropOff") {
          await prisma.venueDropOff.upsert({ where: { venueId: id }, create: { venueId: id, ...data }, update: data });
        } else {
          await prisma.venueDetail.upsert({ where: { venueId: id }, create: { venueId: id, ...data }, update: data });
        }
        // Staff have looked at this section's sizes, so its tech-spec questions go (part 2)
        await prisma.venue.update({ where: { id }, data: { checkedAt: JSON.stringify(checked), sizesToCheck: withoutSection(venue.sizesToCheck, key), ...(sources !== undefined ? { aiFieldSources: sources } : {}) } });
      }
    }
  } catch (e) {
    if (e instanceof DirectoryInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  await touchVenue(id); // so the apps' "changed since" pulls pick it up
  return NextResponse.json(await load(id, true));
}
