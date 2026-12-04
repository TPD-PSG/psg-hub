// Standard crew pay by position (crew booking, 5 Dec 2026). GET: the list (PSG staff). PUT: replace
// the list (admins, or staff who can edit production settings). Pay is what PSG pays someone booked
// via PSG; it's never shown to clients, producers or freelancers.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canEditProductions } from "@/lib/permissions";
import { cleanPayRates, positionKey } from "@/lib/crewBooking";

export const dynamic = "force-dynamic";

async function staff() {
  const u = (await auth())?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  return { canEdit: canEditProductions(u.role, u.permissions) };
}

const list = () => prisma.crewPayRate.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, position: true, dayRate: true, notes: true } });

export async function GET() {
  const s = await staff();
  if ("error" in s) return s.error;
  return NextResponse.json({ rates: await list(), canEdit: s.canEdit });
}

export async function PUT(req: Request) {
  const s = await staff();
  if ("error" in s) return s.error;
  if (!s.canEdit) return NextResponse.json({ error: "Only admins, or staff who can edit production settings, can change pay rates" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const r = cleanPayRates((body as { rates?: unknown }).rates);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const keys = r.data.map(x => positionKey(x.position));
  await prisma.$transaction([
    prisma.crewPayRate.deleteMany({ where: { key: { notIn: keys } } }),
    ...r.data.map((x, i) => prisma.crewPayRate.upsert({
      where: { key: keys[i] },
      create: { position: x.position, key: keys[i], dayRate: x.dayRate, notes: x.notes, sortOrder: i },
      update: { position: x.position, dayRate: x.dayRate, notes: x.notes, sortOrder: i },
    })),
  ]);
  return NextResponse.json({ rates: await list(), canEdit: true });
}
