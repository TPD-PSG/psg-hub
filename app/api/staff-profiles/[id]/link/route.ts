// Replacing TeamTrack, TWS stage part a (7 Dec 2026): link a TWS staff profile to the crew directory.
// GET ?q= who they could be (same email first; names and departments only, no rates); POST {crewId}
// links them, or {add: true} adds them to the directory as TWS-only and links; DELETE undoes it.
// PSG staff who can open the workshop's space, as for the rest of the profile.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForWorkshop } from "@/lib/staffServer";
import { addToDirectory, linkCandidates, linkProfile, linkedView, unlinkProfile } from "@/lib/twsLink";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function open(params: Ctx["params"]) {
  const id = (await params).id;
  const p = /^\d+$/.test(id) ? await prisma.staffProfile.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true, name: true, email: true, crewId: true } }) : null;
  if (!p) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const who = await staffForWorkshop(p.entityId);
  if ("error" in who) return who;
  return { p, who };
}
const now = async (id: number) => linkedView((await prisma.staffProfile.findUnique({ where: { id }, select: { crewId: true } }))?.crewId ?? null);

export async function GET(req: NextRequest, { params }: Ctx) {
  const o = await open(params);
  if ("error" in o) return o.error;
  return NextResponse.json({ linked: await linkedView(o.p.crewId), candidates: o.p.crewId ? [] : await linkCandidates(o.p, req.nextUrl.searchParams.get("q") ?? "") });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const o = await open(params);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = b.add === true ? await addToDirectory(o.p.id) : Number.isInteger(Number(b.crewId)) && Number(b.crewId) > 0 ? await linkProfile(o.p.id, Number(b.crewId)) : { error: "Pick who to link them to", status: 400 };
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ linked: await now(o.p.id) });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const o = await open(params);
  if ("error" in o) return o.error;
  const r = await unlinkProfile(o.p.id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ linked: null });
}
