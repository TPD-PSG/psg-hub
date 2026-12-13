// Finance › Projections (13 Dec 2026, Toby: sign-off by admins): a signed-off version is locked. Nothing that
// changes its figures is allowed until an admin unlocks it: its lines, staff plan and settings, and the
// year's shared figures (start balances, staff rates, tax settings) while any version of the year is signed
// off. Naming it, marking it main, saving it as a new version and the alert level are still allowed.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const LOCKED = "This version is signed off, so it's locked. An admin can unlock it, or save it as a new version to change it.";
const YEAR_LOCKED = (label: string) => `${label} of this year is signed off, so the year's shared figures are locked. An admin can unlock it first.`;

/** A 409 answer when the version (id from the route) is signed off; with `year`, when any of the year's versions is. */
export async function lockCheck(rawId: string | number, year = false): Promise<NextResponse | null> {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const v = await prisma.projectionVersion.findUnique({ where: { id }, select: { signedAt: true, projectionId: true } });
  if (!v) return null;
  if (v.signedAt) return NextResponse.json({ error: LOCKED, locked: true }, { status: 409 });
  if (year) {
    const other = await prisma.projectionVersion.findFirst({ where: { projectionId: v.projectionId, signedAt: { not: null } }, select: { label: true } });
    if (other) return NextResponse.json({ error: YEAR_LOCKED(other.label), locked: true }, { status: 409 });
  }
  return null;
}
