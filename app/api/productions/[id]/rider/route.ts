// Production riders, stage 1 (14 Dec 2026). GET: anyone who can open the production's Rider section
// (?copyList=1: PSG staff, other shows' riders to copy). POST { from: "template" | productionId }: PSG staff
// start the rider from PSG's standard template or a copy of another show's (its pictures too). PUT: PSG staff
// save it all; pictures under sections that have gone are removed.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { NEEDS_SELECT, contactOptions } from "@/lib/riderServer";
import { copyPictures, dropOrphans, listPictures } from "@/lib/riderPictures";
import {
  RiderInputError, cleanContactPicks, copyRider, fromRow, nextVersion, parseRider, readJson, resolveContacts, templateRider, toRow,
} from "@/lib/riderCore";

const isStaff = (role: string) => role === "admin" || role === "member";

async function load(productionId: number, staff: boolean) {
  const r = await prisma.productionRider.findUnique({ where: { productionId } });
  if (!r) return null;
  const [options, needs, haulage, pictures] = await Promise.all([
    contactOptions(productionId),
    prisma.productionFitNeeds.findUnique({ where: { productionId }, select: NEEDS_SELECT }),
    staff ? prisma.haulageMovement.findMany({ where: { productionId }, select: { haulageCompany: true, vehicleInfo: true }, orderBy: { departureAt: "asc" } }) : Promise.resolve([]),
    listPictures(r.id, pid => `/api/productions/${productionId}/rider/pictures/${pid}`),
  ]);
  const picks = cleanContactPicks(readJson(r.contactKeys, []));
  return {
    id: r.id, ...fromRow(r), version: r.version, nextVersion: nextVersion(r), sentAt: r.sentAt, changedAt: r.changedAt, updatedAt: r.updatedAt,
    contactPicks: picks, contacts: resolveContacts(picks, options), needs, pictures,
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
  let data, copyFrom: number | null = null;
  if (body?.from === "template") data = templateRider();
  else {
    const fromId = Number(body?.from);
    if (!Number.isInteger(fromId) || fromId <= 0 || fromId === productionId) return NextResponse.json({ error: "Pick the template or a show to copy" }, { status: 400 });
    const src = await requireProductionAccess(fromId);
    if ("error" in src) return NextResponse.json({ error: "You can't open that show" }, { status: 403 });
    const row = await prisma.productionRider.findUnique({ where: { productionId: fromId } });
    if (!row) return NextResponse.json({ error: "That show has no rider to copy" }, { status: 404 });
    data = copyRider(fromRow(row));
    copyFrom = row.id;
  }
  let created;
  try {
    created = await prisma.productionRider.create({ data: { productionId, ...toRow(data), updatedById: access.userId }, select: { id: true } });
  } catch {
    return NextResponse.json({ error: "This show already has a rider" }, { status: 409 });
  }
  if (copyFrom) await copyPictures(copyFrom, created.id);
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
  await dropOrphans(row.id, data.sections.map(s => s.id));
  return NextResponse.json({ rider: await load(productionId, true), canEdit: true });
}
