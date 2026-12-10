// Group H&S stage 6 (10 Dec 2026): reports filed straight to a group H&S company (e.g. the Cockshute yard),
// usually from a phone. A company with its own space in the Hub (e.g. The Workshop Stoke) files to that
// space's floor log instead, so it's where it has always been. Any staff member can report; the H&S
// leads and that company's own H&S lead follow them up. A report can name the risk assessment it touches.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hsCompanyAccess } from "@/lib/incidentRoute";
import { createIncident, incidentAccess, readPhotos, readReport, INCIDENT_INCLUDE, hsLeadIds } from "@/lib/incidents";
import { incidentPath, incidentRef } from "@/lib/incidentsCore";
import { linkRa } from "@/lib/hsIncidents";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function company(raw: string) {
  const id = Number(raw);
  if (!Number.isInteger(id)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const access = await hsCompanyAccess(id);
  if ("error" in access) return access;
  const c = await prisma.hsCompany.findUnique({ where: { id }, select: { id: true, name: true, entityId: true, entity: { select: { hasSpace: true, archived: true } } } });
  return { c: c!, ...access };
}

export async function GET(_: NextRequest, ctx: Ctx) {
  const x = await company((await ctx.params).id);
  if ("error" in x) return x.error;
  const { lead, manage } = await incidentAccess(x.userId, x.role, { productionId: null, entityId: null, hsCompanyId: x.c.id });
  const incidents = await prisma.incident.findMany({
    where: { hsCompanyId: x.c.id, ...(manage ? {} : { OR: [{ reportedById: x.userId }, { actions: { some: { ownerId: x.userId } } }] }) },
    orderBy: { occurredAt: "desc" }, include: INCIDENT_INCLUDE,
  });
  // Who can own an action: the company's own H&S leads, the group leads and the admins
  const people = manage ? await prisma.user.findMany({
    where: { deactivatedAt: null, OR: [{ role: "admin" }, { id: { in: await leadsOf(x.c.id) } }] }, select: { id: true, name: true }, orderBy: { name: "asc" },
  }) : [];
  return NextResponse.json({ incidents, lead, manage, people });
}
async function leadsOf(companyId: number) {
  const own = (await prisma.hsRole.findMany({ where: { companyId, userId: { not: null } }, select: { userId: true } })).map(r => r.userId!);
  return [...own, ...(await hsLeadIds())];
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const x = await company((await ctx.params).id);
  if ("error" in x) return x.error;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = readReport(body);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const ph = readPhotos(body.photos);
  if ("error" in ph) return NextResponse.json({ error: ph.error }, { status: 400 });
  const raId = Number(body.raId) || null;
  if (raId && !(await prisma.hsRiskAssessment.findFirst({ where: { id: raId, status: { not: "archived" } }, select: { id: true } }))) return NextResponse.json({ error: "Pick a risk assessment from the register" }, { status: 400 });
  const space = x.c.entityId && x.c.entity?.hasSpace && !x.c.entity.archived;
  const owner = space ? { productionId: null, entityId: x.c.entityId!, hsCompanyId: null } : { productionId: null, entityId: null, hsCompanyId: x.c.id };
  const inc = await createIncident(owner, r.data, { userId: x.userId, viaQr: false }, ph.photos);
  if (raId) await linkRa(inc.id, raId, x.userId);
  const full = await prisma.incident.findUnique({ where: { id: inc.id }, include: INCIDENT_INCLUDE });
  return NextResponse.json({ id: inc.id, ref: incidentRef(inc), path: incidentPath(full!), incident: full }, { status: 201 });
}
