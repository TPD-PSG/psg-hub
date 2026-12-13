// Who can see and change a client's notes and files (13 Dec 2026): PSG staff (admin or member), as for the client page.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";

export async function clientStaff() {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as const;
  return { userId: Number(u.id) || null, role: u.role, finance: u.role === "admin" || canAccess(parsePerms(u.permissions ?? null), "finance", u.role) } as const;
}
