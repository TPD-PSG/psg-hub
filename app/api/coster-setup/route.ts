// The standard setup new staffing costers start from (4 Dec 2026). GET: what it is and who saved
// it (PSG staff). DELETE: back to PSG's original (admins, or staff who can edit production settings).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canEditProductions } from "@/lib/permissions";
import { loadSetup, SETUP_KEY } from "@/lib/staffingCosterServer";

export const dynamic = "force-dynamic";

async function staff() {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  return { canSetup: canEditProductions(u.role, u.permissions) };
}

export async function GET() {
  const s = await staff();
  if ("error" in s) return s.error;
  const saved = await loadSetup();
  return NextResponse.json({ ...saved, canSave: s.canSetup });
}

export async function DELETE() {
  const s = await staff();
  if ("error" in s) return s.error;
  if (!s.canSetup) return NextResponse.json({ error: "Only admins, or staff who can edit production settings, can change the standard setup" }, { status: 403 });
  await prisma.setting.deleteMany({ where: { key: SETUP_KEY } });
  return NextResponse.json(await loadSetup());
}
