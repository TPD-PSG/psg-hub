// Approving an inter-company month (stage 4, 11 Dec 2026). POST { action: "approve" | "unapprove",
// company: "PSG" | "TWS" }: that company's named approvers only (checked in lib/intercompanyMonths).
// Outside /api/finance so approvers without the Finance section can approve.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { approve, unapprove } from "@/lib/intercompanyMonths";
import { COS, type Co } from "@/lib/intercompanyCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const b = await req.json().catch(() => ({})) as { action?: unknown; company?: unknown };
  if (b.action === "approve" || b.action === "unapprove") {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const u = session.user as { id?: string; role?: string };
    if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
    if (!COS.includes(b.company as Co)) return NextResponse.json({ error: "Say which company you're approving for" }, { status: 400 });
    const r = b.action === "approve" ? await approve(month, b.company as Co, Number(u.id)) : await unapprove(month, b.company as Co, Number(u.id));
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
