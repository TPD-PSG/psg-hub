import { companyLimit, scopedEntityId } from "@/lib/companyScope";
import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { loadProductionsForViewer } from "@/lib/productionList";
import { parsePerms } from "@/lib/permissions";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)
import { END_BEFORE_START, sentOr, wrongWayRound } from "@/lib/dateOrder";

export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams;
  const list = await loadProductionsForViewer({ archived: q.get("archived") === "1" });
  // ?slim=1: names and venues only, for pick lists (round 4 audit: the Reports Move list loaded every show in full)
  if (q.get("slim") === "1") return NextResponse.json(list.map(p => ({ id: p.id, name: p.name, isTour: !!p.isTour, venue: p.venue ?? null, venueRef: p.venueRef ? { name: p.venueRef.name, city: p.venueRef.city ?? null } : null })));
  return NextResponse.json(list);
}

export async function POST(req: NextRequest) {
  // Creating productions is for PSG staff (it was open to anyone signed in)
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Only PSG staff can create productions" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const backwards = wrongWayRound([[sentOr(body, "startDate"), sentOr(body, "endDate"), END_BEFORE_START]]);
  if (backwards) return backwards;
  const bad = missing(body, { name: "Give the production a name" });
  if (bad) return bad;
  // Someone limited to certain companies creates productions within them (else they'd lose sight of it)
  const limit = role === "admin" ? null : await companyLimit(Number((session?.user as { id?: string } | undefined)?.id));
  const ent = scopedEntityId(limit, body.entityId ? Number(body.entityId) : null);
  if ("error" in ent) return NextResponse.json({ error: ent.error }, { status: 400 });
  // Every new production belongs to a company (14 Dec 2026): none picked means Production Solutions Group
  if (ent.entityId == null) {
    const psg = await prisma.entity.findFirst({ where: { archived: false, OR: [{ name: "Production Solutions Group" }, { shortName: "PSG" }] }, select: { id: true } });
    // (a database without that company set up, e.g. a fresh test one, leaves it blank rather than refusing)
    if (psg) ent.entityId = psg.id;
  }
  // The same settings as Edit (2 Dec 2026); a venue or client that isn't there is refused, not a server error
  const venueId = body.venueId ? Number(body.venueId) : null;
  if (venueId && !(await prisma.venue.count({ where: { id: venueId } }))) return NextResponse.json({ error: "That venue isn't in the database" }, { status: 400 });
  const bdClientId = body.bdClientId ? Number(body.bdClientId) : null;
  if (bdClientId && !(await prisma.client.count({ where: { id: bdClientId } }))) return NextResponse.json({ error: "That client isn't in BD" }, { status: 400 });
  const text = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const production = await prisma.production.create({
    data: {
      entityId: ent.entityId,
      name: body.name,
      type: text(body.type, 60) ?? "Other",
      venue: body.venue || null,
      startDate: (toDate(body.startDate) ?? null),
      endDate: (toDate(body.endDate) ?? null),
      status: body.status || "planning",
      announcementStatus: body.announcementStatus || "not_announced",
      notes: body.notes || null,
      venueId, bdClientId,
      isTour: body.isTour === true,
      internalStatus: body.internalStatus === "confirmed" ? "confirmed" : "pencil",
      productionManager: text(body.productionManager, 120),
      color: typeof body.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : null,
      reportEmail: text(body.reportEmail, 200),
      sharepointUrl: typeof body.sharepointUrl === "string" && /^https?:\/\//i.test(body.sharepointUrl.trim()) ? body.sharepointUrl.trim().slice(0, 1000) : null,
    },
  });
  // Someone who only sees their own productions goes on its team, so they can open what they made
  const userId = Number((session?.user as { id?: string } | undefined)?.id);
  if (role !== "admin" && userId) {
    const me = await prisma.user.findUnique({ where: { id: userId }, select: { permissions: true } });
    if (!parsePerms(me?.permissions).allProductions) await prisma.productionTeam.create({ data: { productionId: production.id, userId } }).catch(() => {});
  }
  return NextResponse.json(production, { status: 201 });
}
