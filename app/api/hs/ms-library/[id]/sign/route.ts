// Group H&S (11 Dec 2026): a library method statement's sign-off: { step: "written" } (an admin or H&S
// lead) or { step: "countersign", signature } (a director).
import { NextResponse } from "next/server";
import { signMsLibrary } from "@/lib/hsMsLibrary";
import { hsStaff } from "../../../staff";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const r = await signMsLibrary(Number((await params).id) || 0, me, await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
