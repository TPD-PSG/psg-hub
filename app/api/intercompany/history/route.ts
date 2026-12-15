// Inter-company past months (stage 6, 11 Dec 2026): every month with its totals, status, approvals and
// invoice numbers, newest first. Finance and the named approvers (same as the month).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { financeLevel } from "@/lib/permissions";
import { icViewer, pastMonths } from "@/lib/intercompanyMonths";
import { readPartner } from "@/lib/intercompanyCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const me = await icViewer(Number(u.id), u.role ?? "", financeLevel(u.role, u.permissions));
  if (!me) return NextResponse.json({ error: "You need the Finance section, or to be an inter-company approver" }, { status: 403 });
  return NextResponse.json({ months: await pastMonths(new Date(), readPartner(req.nextUrl.searchParams.get("with"))) });
}
