// Inter-company settings (stage 1, 11 Dec 2026). PUT: which companies are PSG and TWS, who approves for
// each, the finance person who gets the task, pay-by days. Admins only, so nobody names themselves approver.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { saveSettings } from "@/lib/intercompany";

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string };
  if (u.role !== "admin") return NextResponse.json({ error: "Only an admin can change who approves" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = await saveSettings(b, Number(u.id));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r.settings);
}
