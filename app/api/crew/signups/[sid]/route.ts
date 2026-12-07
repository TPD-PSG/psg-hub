// Replacing TeamTrack, stage 1c: approve or decline a sign-up (anyone with the Crew area; the proxy checks).
// POST { action: "approve", workerType: "freelancer" | "crew" } or { action: "decline" }.
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { approveSignup, declineSignup, waitingSignups } from "@/lib/crewSignup";
import { isDirectoryType } from "@/lib/crewCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ sid: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  if (!me.canEdit) return NextResponse.json({ error: "Approving sign-ups needs the Crew area" }, { status: 403 });
  const id = Number((await params).sid);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "approve") {
    if (!isDirectoryType(b.workerType)) return NextResponse.json({ error: "Choose freelancer or crew" }, { status: 400 });
    const r = await approveSignup(id, me.userId, b.workerType);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ crewId: r.crewId, emailed: r.emailed, signups: await waitingSignups() });
  }
  if (b.action === "decline") {
    const r = await declineSignup(id);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ signups: await waitingSignups() });
  }
  return NextResponse.json({ error: "Approve or decline?" }, { status: 400 });
}
