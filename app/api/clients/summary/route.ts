// The Clients list's figures (13 Dec 2026), PSG staff only. Money (owed, overdue, sales) only for people with Finance.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import { clientSummaries } from "@/lib/clientSummary";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { role?: string; permissions?: string | null };
  if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const finance = u.role === "admin" || canAccess(parsePerms(u.permissions ?? null), "finance", u.role);
  const s = await clientSummaries(finance);
  return NextResponse.json({ finance, ...s });
}
