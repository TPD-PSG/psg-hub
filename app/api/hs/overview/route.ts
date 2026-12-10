// Group Health & Safety overview (build plan stage 1, 10 Dec 2026): counts for each company, Needs
// you, the residual-risk heat map and what's coming up. Hub staff only; ?company=TWS filters to one.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { companyLimit } from "@/lib/companyScope";
import { hsOverview } from "@/lib/hsOverview";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string } | undefined;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = user.role ?? "member", userId = Number(user.id);
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const raw = new URL(req.url).searchParams.get("company");
  const code = raw && /^[A-Z]{2,5}$/.test(raw) ? raw : null;
  const limit = role === "admin" ? null : await companyLimit(userId);
  return NextResponse.json(await hsOverview({ userId, role, limit, code }));
}
