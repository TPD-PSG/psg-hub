// Replacing TeamTrack, stage 4a: one person's own rates, overriding the role's. GET (PSG staff);
// PUT replaces the list (admins, or staff who can edit production settings).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanPersonRates } from "@/lib/crewPayCardCore";
import { NO_EDIT, personRates, ratesUser, savePersonRates } from "@/lib/crewPayCard";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ crewId: string }> };

async function person(ctx: Ctx) {
  const id = Number((await ctx.params).crewId);
  return Number.isInteger(id) ? prisma.crew.findUnique({ where: { id }, select: { id: true } }) : null;
}
const out = (rows: Awaited<ReturnType<typeof personRates>>) => rows.map(r => ({ ...r, setBy: r.setBy?.name ?? null, updatedAt: r.updatedAt.toISOString() }));

export async function GET(_req: NextRequest, ctx: Ctx) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  const c = await person(ctx);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ rates: out(await personRates(c.id)), canEdit: u.canEdit });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: NO_EDIT }, { status: 403 });
  const c = await person(ctx);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = cleanPersonRates((await req.json().catch(() => ({})) as { rates?: unknown }).rates);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  await savePersonRates(c.id, r.data, u.userId);
  return NextResponse.json({ rates: out(await personRates(c.id)), canEdit: true });
}
