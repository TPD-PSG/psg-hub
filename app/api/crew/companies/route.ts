// Which PSG companies have used each crew member (14 Dec 2026), for the Crew list. PSG staff with Crew.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import { crewCompanies } from "@/lib/crewCompanies";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { role?: string; permissions?: string | null };
  if (u.role !== "admin" && !(u.role === "member" && canAccess(parsePerms(u.permissions ?? null), "crew", u.role)))
    return NextResponse.json({ error: "You need the Crew section" }, { status: 403 });
  return NextResponse.json({ byCrew: await crewCompanies() });
}
