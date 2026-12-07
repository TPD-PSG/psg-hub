// Replacing TeamTrack, stage 4b part 2 (7 Dec 2026): the self-billing agreement for staff. GET the
// wording and every crew member's agreement (PSG staff); PUT {wording} changes it (admins and Finance):
// anyone who signed the old wording is asked to sign again.
import { NextResponse } from "next/server";
import { overview, saveWording, selfBillUser } from "@/lib/crewSelfBill";
import { MAX_WORDING } from "@/lib/crewSelfBillCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await selfBillUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ canEdit: u.canEdit, ...(await overview()) });
}

export async function PUT(req: Request) {
  const u = await selfBillUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only admins and Finance can change the agreement" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { wording?: unknown };
  if (typeof b.wording !== "string") return NextResponse.json({ error: "Put the agreement's wording" }, { status: 400 });
  if (b.wording.length > MAX_WORDING) return NextResponse.json({ error: "That's too long (20,000 characters at most)" }, { status: 400 });
  await saveWording(b.wording);
  return NextResponse.json({ canEdit: true, ...(await overview()) });
}
