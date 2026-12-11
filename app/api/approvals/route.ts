// Approvals (11 Dec 2026): everything waiting for the signed-in staff member to approve or sign off.
import { NextResponse } from "next/server";
import { staffViewer } from "@/lib/staffApp";
import { approvalsFor } from "@/lib/approvals";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await approvalsFor(v));
}
