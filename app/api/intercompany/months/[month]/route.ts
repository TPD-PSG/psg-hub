// Approving an inter-company month (stage 4, 11 Dec 2026). POST { action: "approve" | "unapprove",
// company: "PSG" | "TWS" | "TKN", partner?: "TWS" | "TKN" (the pair, default TWS; Apps stage 7) }: that company's named approvers only (checked in lib/intercompanyMonths).
// POST { action: "send" } (stage 5): once both approved, a task for the finance person; Finance
// editors or the named approvers. Outside /api/finance so approvers without Finance can use it.
// POST { action: "comment", text } (17 Dec 2026): anyone who can see the month adds a comment to its History.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { addComment, approve, icViewer, sendToFinance, unapprove } from "@/lib/intercompanyMonths";
import { financeLevel } from "@/lib/permissions";
import { COS, readPartner, type Co } from "@/lib/intercompanyCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const b = await req.json().catch(() => ({})) as { action?: unknown; company?: unknown; partner?: unknown };
  const partner = readPartner(b.partner);
  if (b.action === "approve" || b.action === "unapprove") {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const u = session.user as { id?: string; role?: string };
    if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
    if (!COS.includes(b.company as Co)) return NextResponse.json({ error: "Say which company you're approving for" }, { status: 400 });
    const r = b.action === "approve" ? await approve(month, b.company as Co, Number(u.id), partner) : await unapprove(month, b.company as Co, Number(u.id), partner);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  if (b.action === "send") {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const u = session.user as { id?: string; role?: string; permissions?: string | null };
    const me = await icViewer(Number(u.id), u.role ?? "", financeLevel(u.role, u.permissions));
    if (!me || (!me.canEdit && !me.approverFor.length)) return NextResponse.json({ error: "Finance or the approvers send it" }, { status: 403 });
    const r = await sendToFinance(month, Number(u.id), partner);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  if (b.action === "comment") {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const u = session.user as { id?: string; role?: string; permissions?: string | null };
    if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
    const me = await icViewer(Number(u.id), u.role ?? "", financeLevel(u.role, u.permissions));
    if (!me) return NextResponse.json({ error: "Finance or the approvers comment here" }, { status: 403 });
    const r = await addComment(month, (b as { text?: unknown }).text, Number(u.id), partner);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
