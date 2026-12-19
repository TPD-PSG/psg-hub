import { NextRequest, NextResponse } from "next/server";
import { audit, describeChanges } from "@/lib/audit";
import { money } from "@/lib/parse";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { removeFile } from "@/lib/storage";
import { loadProductionForViewer } from "@/lib/productionData";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)
import { END_BEFORE_START, sentOr, wrongWayRound } from "@/lib/dateOrder";
import { canEditProductions } from "@/lib/permissions";
import { requireProductionAccess } from "@/lib/access";
import { companyLimit, entityChangeError } from "@/lib/companyScope";

/**
 * Editing or archiving a production: admins, or staff ticked "Can edit production settings" in
 * Admin → Users (3 Dec 2026), on productions they can open. Staff can only move it to a company they see.
 */
async function editor(id: string, body: Record<string, unknown>): Promise<NextResponse | null> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role === "admin") return null;
  if (!canEditProductions(u.role, u.permissions)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const a = await requireProductionAccess(id);
  if ("error" in a) return a.error;
  if ("entityId" in body) {
    const err = entityChangeError(await companyLimit(Number(u.id)), { entityId: body.entityId ? Number(body.entityId) : null });
    if (err) return NextResponse.json({ error: err }, { status: 403 });
  }
  return null;
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await loadProductionForViewer(id);
  if (result.status !== 200) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result.data);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const denied = await editor(id, body);
  if (denied) return denied;
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  const backwards = wrongWayRound([[sentOr(body, "startDate"), sentOr(body, "endDate"), END_BEFORE_START]]);
  if (backwards) return backwards;
  // Round 4 audit: the same checks as making a show (members can edit now, not just admins)
  const venueId = body.venueId ? Number(body.venueId) : null;
  if (venueId && !(Number.isInteger(venueId) && await prisma.venue.count({ where: { id: venueId } }))) return NextResponse.json({ error: "That venue isn't in the database" }, { status: 400 });
  const bdClientId = body.bdClientId ? Number(body.bdClientId) : null;
  if (bdClientId && !(Number.isInteger(bdClientId) && await prisma.client.count({ where: { id: bdClientId } }))) return NextResponse.json({ error: "That client isn't in BD" }, { status: 400 });
  const haulageBudgetLineId = body.haulageBudgetLineId ? Number(body.haulageBudgetLineId) : null;
  if (haulageBudgetLineId && !(Number.isInteger(haulageBudgetLineId) && await prisma.budgetLine.count({ where: { id: haulageBudgetLineId, productionId: Number(id) } }))) return NextResponse.json({ error: "Pick one of this show's budget lines for haulage" }, { status: 400 });
  const before = await prisma.production.findUnique({ where: { id: Number(id) }, select: { name: true, status: true, internalStatus: true, startDate: true, endDate: true, entityId: true, productionManager: true, isTour: true, venueId: true, bdClientId: true } });
  const production = await prisma.production.update({
    where: { id: Number(id) },
    data: {
      name: body.name,
      type: body.type,
      venue: body.venue || null,
      venueId,
      isTour: body.isTour ?? false,
      startDate: (toDate(body.startDate) ?? null),
      endDate: (toDate(body.endDate) ?? null),
      status: body.status,
      announcementStatus: body.announcementStatus || "not_announced",
      internalStatus: body.internalStatus || "pencil",
      productionManager: body.productionManager || null,
      color: body.color || null,
      notes: body.notes || null,
      // Show Report Email left the form (10 Dec 2026: reports are matched by subject and sender, never this); only
      // change it when a caller still sends it, so saving the form doesn't clear stored addresses
      ...("reportEmail" in body ? { reportEmail: body.reportEmail || null } : {}),
      sharepointUrl: typeof body.sharepointUrl === "string" && /^https?:\/\//i.test(body.sharepointUrl.trim()) ? body.sharepointUrl.trim().slice(0, 1000) : null,
      haulageBudgetLineId,
      bdClientId,
      // Only when the form sends it, so older callers don't clear it
      ...("entityId" in body ? { entityId: body.entityId ? Number(body.entityId) : null } : {}),
    },
  });
  // Audit log (14 Dec 2026): the settings that matter, not every note
  if (before) {
    const names = new Map((await prisma.entity.findMany({ where: { id: { in: [before.entityId, production.entityId].filter((x): x is number => x != null) } }, select: { id: true, name: true } })).map(e => [e.id, e.name]));
    const co = (v: number | null) => (v == null ? null : names.get(v) ?? `company ${v}`);
    const detail = [
      describeChanges(before, production, { name: "name", status: "status", internalStatus: "pencil/confirmed", startDate: "start", endDate: "end", productionManager: "PM", isTour: "touring" }),
      before.entityId !== production.entityId ? `company ${co(before.entityId) ?? "none"} → ${co(production.entityId) ?? "none"}` : "",
      before.venueId !== production.venueId ? "venue changed" : "",
      before.bdClientId !== production.bdClientId ? "client changed" : "",
    ].filter(Boolean).join("; ");
    if (detail) await audit({ area: "productions", action: "production changed", targetType: "production", targetId: production.id, productionId: production.id, label: production.name, detail });
  }
  return NextResponse.json(production);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const denied = await editor(id, body);
  if (denied) return denied;
  const data: Record<string, unknown> = {};
  if (typeof body.archived === "boolean") {
    data.archived = body.archived;
    data.archivedAt = body.archived ? new Date() : null;
  }
  if (typeof body.advancingStatus === "string") data.advancingStatus = body.advancingStatus;
  if ("contraEstimate" in body || "contraActual" in body) {
    // Contra figures are budget figures: not for people whose Budget tab is hidden; numbers only (round 4 audit)
    const a = await requireProductionAccess(id, "budget");
    if ("error" in a) return a.error;
    for (const k of ["contraEstimate", "contraActual"] as const) if (k in body) {
      if (body[k] === "" || body[k] == null) data[k] = null;
      else { const m = money(body[k]); if (m == null) return NextResponse.json({ error: "Contra figures must be amounts" }, { status: 400 }); data[k] = m; }
    }
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "No valid fields" }, { status: 400 });
  const production = await prisma.production.update({
    where: { id: Number(id) },
    data,
  });
  if (typeof body.archived === "boolean") await audit({ area: "productions", action: body.archived ? "production archived" : "production restored", targetType: "production", targetId: production.id, productionId: production.id, label: production.name });
  return NextResponse.json(production);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const pid = Number(id);
  // Accident and incident reports (including RIDDOR) must be kept: archive the show instead (audit round 2)
  const incidents = await prisma.incident.count({ where: { productionId: pid } });
  if (incidents) return NextResponse.json({ error: `This show has ${incidents} accident/incident report${incidents === 1 ? "" : "s"}, which must be kept. Archive the production instead.` }, { status: 409 });
  // Events (stage 1.2, 19 Dec 2026): a production that is also an event would take the event with it
  if (await prisma.eventRecord.count({ where: { productionId: pid } })) return NextResponse.json({ error: "This production is also an event. Untick \"Production managed by PSG\" on the event to take it out of Productions; nothing is deleted." }, { status: 409 });
  // Note the production's stored files so they can be removed from R2 once the rows are gone
  // (company expenses and their receipts are kept: they're unlinked from the production, not deleted)
  const [docs, hs, reports, spend] = await Promise.all([
    prisma.productionDocument.findMany({ where: { productionId: pid }, select: { fileKey: true } }),
    prisma.hSDocument.findMany({ where: { productionId: pid }, select: { fileKey: true } }),
    prisma.showReport.findMany({ where: { productionId: pid }, select: { pdfKey: true } }),
    prisma.spendDocument.findMany({ where: { expense: { budgetLine: { productionId: pid } } }, select: { fileKey: true } }),
  ]);
  const gone = await prisma.production.delete({ where: { id: pid }, select: { name: true } });
  await audit({ area: "productions", action: "production deleted", targetType: "production", targetId: pid, label: gone.name }, session);
  const keys = new Set([...docs, ...hs, ...spend].map(d => d.fileKey).concat(reports.map(r => r.pdfKey)));
  for (const key of keys) await removeFile(key);
  return NextResponse.json({ ok: true });
}
