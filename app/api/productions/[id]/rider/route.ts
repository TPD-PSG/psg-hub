// Production riders, stage 1 (14 Dec 2026). GET: anyone who can open the production's Rider section
// (?copyList=1: PSG staff, other shows' riders to copy). POST { from: "template" | productionId }: PSG staff
// start the rider from PSG's standard template or a copy of another show's. PUT: PSG staff save it all.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { NEED_FIELDS } from "@/lib/fitCheckCore";
import {
  RiderInputError, cleanContactPicks, copyRider, fromRow, nextVersion, parseRider, readJson, resolveContacts, templateRider, toRow, type ContactOption,
} from "@/lib/riderCore";

const isStaff = (role: string) => role === "admin" || role === "member";

/** Stage 2: everyone who can go on the tour contact list, the show's Contacts then its PSG team. */
async function contactOptions(productionId: number): Promise<ContactOption[]> {
  const [contacts, team] = await Promise.all([
    prisma.productionContact.findMany({ where: { productionId }, select: { id: true, name: true, company: true, role: true, email: true, phone: true }, orderBy: [{ section: "asc" }, { sortOrder: "asc" }] }),
    prisma.productionTeam.findMany({ where: { productionId, user: { deactivatedAt: null } }, select: { user: { select: { id: true, name: true, email: true, mobile: true } } } }),
  ]);
  return [
    ...contacts.map(c => ({ key: `contact:${c.id}`, group: "Contacts" as const, name: c.name, role: c.role, company: c.company, email: c.email, phone: c.phone })),
    ...team.map(t => ({ key: `user:${t.user.id}`, group: "PSG team" as const, name: t.user.name, role: null, company: "Production Solutions Group", email: t.user.email, phone: t.user.mobile })),
  ];
}

const NEEDS_SELECT = Object.fromEntries([...NEED_FIELDS.map(f => [f.key, true]), ["notes", true]]);

async function load(productionId: number, staff: boolean) {
  const r = await prisma.productionRider.findUnique({ where: { productionId } });
  if (!r) return null;
  const [options, needs, haulage] = await Promise.all([
    contactOptions(productionId),
    prisma.productionFitNeeds.findUnique({ where: { productionId }, select: NEEDS_SELECT }),
    staff ? prisma.haulageMovement.findMany({ where: { productionId }, select: { haulageCompany: true, vehicleInfo: true }, orderBy: { departureAt: "asc" } }) : Promise.resolve([]),
  ]);
  const picks = cleanContactPicks(readJson(r.contactKeys, []));
  return {
    id: r.id, ...fromRow(r), version: r.version, nextVersion: nextVersion(r), sentAt: r.sentAt, changedAt: r.changedAt, updatedAt: r.updatedAt,
    contactPicks: picks, contacts: resolveContacts(picks, options), needs,
    // Staff only: who could be added to the contact list, and the show's haulage to fill from
    ...(staff ? { contactOptions: options, haulage } : {}),
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  const canEdit = isStaff(access.role);
  if (new URL(req.url).searchParams.get("copyList")) {
    if (!canEdit) return NextResponse.json({ error: "Only PSG staff can copy riders" }, { status: 403 });
    const rows = await prisma.productionRider.findMany({
      where: { productionId: { not: Number(id) } },
      select: { productionId: true, version: true, updatedAt: true, production: { select: { name: true, archived: true } } },
      orderBy: { updatedAt: "desc" }, take: 100,
    });
    // Only shows this person can open (company limits and team-only staff)
    const ok = await Promise.all(rows.map(r => requireProductionAccess(r.productionId).then(a => !("error" in a))));
    return NextResponse.json(rows.filter((_, i) => ok[i]).map(r => ({ productionId: r.productionId, name: r.production.name, archived: r.production.archived, version: r.version, updatedAt: r.updatedAt })));
  }
  return NextResponse.json({ rider: await load(Number(id), canEdit), canEdit });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (!isStaff(access.role)) return NextResponse.json({ error: "Only PSG staff can start a rider" }, { status: 403 });
  const productionId = Number(id);
  const body = await req.json().catch(() => ({}));
  if (await prisma.productionRider.findUnique({ where: { productionId }, select: { id: true } })) {
    return NextResponse.json({ error: "This show already has a rider" }, { status: 409 });
  }
  let data;
  if (body?.from === "template") data = templateRider();
  else {
    const fromId = Number(body?.from);
    if (!Number.isInteger(fromId) || fromId <= 0 || fromId === productionId) return NextResponse.json({ error: "Pick the template or a show to copy" }, { status: 400 });
    const src = await requireProductionAccess(fromId);
    if ("error" in src) return NextResponse.json({ error: "You can't open that show" }, { status: 403 });
    const row = await prisma.productionRider.findUnique({ where: { productionId: fromId } });
    if (!row) return NextResponse.json({ error: "That show has no rider to copy" }, { status: 404 });
    data = copyRider(fromRow(row));
  }
  try {
    await prisma.productionRider.create({ data: { productionId, ...toRow(data), updatedById: access.userId } });
  } catch {
    return NextResponse.json({ error: "This show already has a rider" }, { status: 409 });
  }
  return NextResponse.json({ rider: await load(productionId, true), canEdit: true }, { status: 201 });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (!isStaff(access.role)) return NextResponse.json({ error: "Only PSG staff can change the rider" }, { status: 403 });
  const productionId = Number(id);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  const row = await prisma.productionRider.findUnique({ where: { productionId }, select: { id: true, updatedAt: true, sentAt: true } });
  if (!row) return NextResponse.json({ error: "This show has no rider yet" }, { status: 404 });
  // Two people editing: the second save is refused rather than wiping the first one's changes
  if (body.updatedAt && new Date(String(body.updatedAt)).getTime() !== row.updatedAt.getTime()) {
    return NextResponse.json({ error: "Someone else changed this rider while you were editing. Reload to see their changes." }, { status: 409 });
  }
  let data, picks;
  try {
    data = parseRider(body as Record<string, unknown>);
    picks = cleanContactPicks((body as Record<string, unknown>).contactPicks);
  } catch (e) {
    if (e instanceof RiderInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  // Only people on this show can go on its contact list
  const known = new Set((await contactOptions(productionId)).map(o => o.key));
  picks = picks.filter(p => known.has(p.key));
  await prisma.productionRider.update({
    where: { id: row.id },
    data: { ...toRow(data), contactKeys: JSON.stringify(picks), updatedById: access.userId, ...(row.sentAt ? { changedAt: new Date() } : {}) },
  });
  return NextResponse.json({ rider: await load(productionId, true), canEdit: true });
}
