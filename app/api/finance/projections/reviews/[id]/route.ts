// Finance › Projections quarterly reviews (13 Dec 2026): one review. GET it; PATCH { summary, actions,
// note: { key, text }, refresh: true (work the figures out again, against the year's main version) } while
// it's a draft; { signOff: true / false } by an admin only (signing off fixes it); DELETE a draft.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { MAIN_SELECT, pickMain } from "@/lib/projectionsData";
import { reviewFigures } from "@/lib/projectionsReview";
import { loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const gone = () => NextResponse.json({ error: "That review isn't there any more" }, { status: 404 });
const SIGNED = "This review is signed off, so it's fixed. An admin can unlock it.";
const parse = <T,>(s: string, d: T): T => { try { return JSON.parse(s) as T; } catch { return d; } };

async function find(ctx: Ctx) {
  const id = positiveId((await ctx.params).id);
  return id ? prisma.projectionReview.findUnique({ where: { id }, include: { projection: { select: { id: true, yearEnd: true, entity: { select: { name: true } }, ...MAIN_SELECT } } } }) : null;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const r = await find(ctx);
  if (!r) return gone();
  const ids = [r.createdById, r.signedById].filter((x): x is number => x != null);
  const users = new Map((ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map(u => [u.id, u.name]));
  return NextResponse.json({
    id: r.id, quarter: r.quarter, quarterEnd: r.quarterEnd.toISOString().slice(0, 10), company: r.projection.entity.name, yearEnd: r.projection.yearEnd.toISOString().slice(0, 10), projectionId: r.projectionId,
    figures: parse(r.figures, null), figuresAt: r.figuresAt?.toISOString() ?? null, summary: r.summary, actions: r.actions, notes: parse<Record<string, string>>(r.notes, {}),
    by: r.createdById ? users.get(r.createdById) ?? null : null, signed: r.signedAt ? { at: r.signedAt.toISOString(), by: r.signedById ? users.get(r.signedById) ?? null : null } : null,
    canEdit: who.canEdit && !r.signedAt, admin: who.admin, mayEdit: who.canEdit,
    mainId: pickMain(r.projection)?.id ?? null,
  });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const r = await find(ctx);
  if (!r) return gone();
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (b.signOff !== undefined) {
    if (!who.admin) return NextResponse.json({ error: "Only an admin can sign off or unlock a review" }, { status: 403 });
    await prisma.projectionReview.update({ where: { id: r.id }, data: b.signOff === true ? { signedAt: r.signedAt ?? new Date(), signedById: r.signedById ?? who.userId } : { signedAt: null, signedById: null } });
    return NextResponse.json({ ok: true });
  }
  if (r.signedAt) return NextResponse.json({ error: SIGNED, locked: true }, { status: 409 });
  const data: { summary?: string; actions?: string; notes?: string; figures?: string; figuresAt?: Date; versionId?: number } = {};
  if (b.summary !== undefined) data.summary = String(b.summary ?? "").slice(0, 5000);
  if (b.actions !== undefined) data.actions = String(b.actions ?? "").slice(0, 5000);
  if (b.note !== undefined) {
    const n = (b.note && typeof b.note === "object" ? b.note : {}) as { key?: unknown; text?: unknown };
    const key = String(n.key ?? "");
    if (!/^(in|out)\|\d{0,5}$/.test(key)) return NextResponse.json({ error: "That Sage code row isn't in the review" }, { status: 400 });
    const notes = parse<Record<string, string>>(r.notes, {});
    const text = String(n.text ?? "").trim().slice(0, 500);
    if (text) notes[key] = text; else delete notes[key];
    data.notes = JSON.stringify(notes);
  }
  if (b.refresh === true) {
    const top = pickMain(r.projection);
    const v = top ? await loadVersion(top.id) : null;
    if (!v) return NextResponse.json({ error: "This year has no version to review against" }, { status: 400 });
    data.figures = JSON.stringify(await reviewFigures(v, r.quarter));
    data.figuresAt = new Date();
    data.versionId = v.id;
  }
  await prisma.projectionReview.update({ where: { id: r.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const r = await find(ctx);
  if (!r) return gone();
  if (r.signedAt) return NextResponse.json({ error: SIGNED, locked: true }, { status: 409 });
  await prisma.projectionReview.delete({ where: { id: r.id } });
  return NextResponse.json({ ok: true });
}
