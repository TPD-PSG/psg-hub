// Finance › Projections (12 Dec 2026): who may open and change projections. Admins, and PSG staff with
// the Finance section AND the Projections tick (Admin › Users); Finance "view only" can look, not change.
// Pay in the staff plan needs the See salaries tick too (admins always see it).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canSeeSalaries, projectionsLevel } from "@/lib/permissions";

export async function requireProjections(edit = false): Promise<{ userId: number; admin: boolean; canEdit: boolean; seeSalaries: boolean } | { error: NextResponse }> {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const level = projectionsLevel(u.role, u.permissions);
  if (!level) return { error: NextResponse.json({ error: "Projections are for admins and people with the Projections tick" }, { status: 403 }) };
  if (edit && level !== "edit") return { error: NextResponse.json({ error: "You have view-only access to Finance, so you can look at projections but not change them" }, { status: 403 }) };
  return { userId: Number(u.id), admin: u.role === "admin", canEdit: level === "edit", seeSalaries: canSeeSalaries(u.role, u.permissions) };
}
