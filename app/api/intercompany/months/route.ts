// Inter-company months, for Finance and the named approvers (stage 4, 11 Dec 2026). Outside
// /api/finance so a director who approves but hasn't the Finance section can open it; checks itself.
// GET ?month=YYYY-MM (default this month)&with=TWS|TKN (the pair, default TWS; Apps stage 7): the lines, totals, net, approvals, steps and both companies.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { financeLevel } from "@/lib/permissions";
import { icViewer, monthView, parties } from "@/lib/intercompanyMonths";
import { readPartner, ukMonth } from "@/lib/intercompanyCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const me = await icViewer(Number(u.id), u.role ?? "", financeLevel(u.role, u.permissions));
  if (!me) return NextResponse.json({ error: "You need the Finance section, or to be an inter-company approver" }, { status: 403 });
  const v = await monthView(req.nextUrl.searchParams.get("month") || ukMonth(), readPartner(req.nextUrl.searchParams.get("with")));
  if (!v) return NextResponse.json({ error: "Not a month" }, { status: 400 });
  return NextResponse.json({ ...v, canEdit: me.canEdit, me: { id: me.userId, approverFor: me.approverFor }, parties: await parties() });
}
