// Shared venue directory, part 2 (6 Dec 2026): sizes read from a venue's tech spec that staff need to check.
// GET the list; POST { field, use } to accept the suggested size or turn it down; POST { reread: true } to read
// the tech spec again (fills only empty fields). PSG staff only for changes.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/spaceStaffPage";
import { touchVenue } from "@/lib/night-run-sync";
import { readCheckList } from "@/lib/venueSizesCore";
import { answerSizeCheck, readVenueSizes } from "@/lib/venueSizes";

export const dynamic = "force-dynamic";

const roleOf = (session: { user?: unknown } | null) => (session?.user as { role?: string } | undefined)?.role;

async function list(id: number) {
  const v = await prisma.venue.findUnique({ where: { id }, select: { sizesToCheck: true, sizesReadAt: true } });
  return v ? { items: readCheckList(v.sizesToCheck), readAt: v.sizesReadAt } : null;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const out = Number.isInteger(id) ? await list(id) : null;
  return out ? NextResponse.json(out) : NextResponse.json({ error: "Venue not found" }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaffRole(roleOf(session))) return NextResponse.json({ error: "Only PSG staff can change the venue directory" }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await prisma.venue.findUnique({ where: { id }, select: { id: true } }))) {
    return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  }
  const body = await req.json().catch(() => ({})) as { field?: unknown; use?: unknown; reread?: unknown };
  if (body.reread === true) {
    await readVenueSizes(id);
  } else {
    if (typeof body.field !== "string" || typeof body.use !== "boolean") return NextResponse.json({ error: "Say which size, and whether to use it" }, { status: 400 });
    const r = await answerSizeCheck(id, body.field, body.use);
    if (r === "not_found") return NextResponse.json({ error: "That size isn't waiting to be checked" }, { status: 404 });
    if (r === "no_suggestion") return NextResponse.json({ error: "There's no size to use: press Edit and type it in" }, { status: 400 });
  }
  await touchVenue(id);
  return NextResponse.json(await list(id));
}
