// Crew app, Me › Bank details (8 Dec 2026): what we pay them into (masked), and changing it.
// A change is saved straight away, Finance is told, and payment runs warn until Finance has checked it by phone.
import { NextRequest, NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { ownBank, saveOwnBank } from "@/lib/crewOwnBank";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ bank: await ownBank(u.crew.id) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const r = await saveOwnBank(u.crew.id, await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ changed: r.changed, bank: await ownBank(u.crew.id) });
}
