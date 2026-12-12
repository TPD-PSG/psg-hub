// Two-step sign-in (13 Dec 2026, round 5 audit): set up your authenticator app, see where you are,
// and make new recovery codes. Your own login only.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { confirmTwoStep, newRecovery, startTwoStep, twoStepState } from "@/lib/twoStep";
import { allowUse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function me() {
  const s = await auth();
  const id = Number((s?.user as { id?: string } | undefined)?.id);
  return id || null;
}

export async function GET() {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const st = await twoStepState(id);
  if (!st) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ on: st.on, onAt: st.onAt, needed: st.needed, recoveryLeft: st.recoveryLeft });
}

export async function POST(req: Request) {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { action?: string; code?: unknown };
  const code = typeof b.code === "string" ? b.code.replace(/\s/g, "") : "";
  if (b.action === "start") {
    const st = await twoStepState(id);
    if (st?.on) return NextResponse.json({ error: "Two-step sign-in is on already" }, { status: 409 });
    return NextResponse.json(await startTwoStep(id));
  }
  // Codes typed here are limited like sign-in: 10 tries in 15 minutes
  if (!allowUse(`twostep:${id}`, 10, 15 * 60_000)) return NextResponse.json({ error: "Too many tries. Wait a few minutes." }, { status: 429 });
  if (b.action === "confirm") {
    const r = await confirmTwoStep(id, code);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, codes: r.codes });
  }
  if (b.action === "recovery") {
    const r = await newRecovery(id, code);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, codes: r.codes });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
