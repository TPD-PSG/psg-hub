// Advert templates (build plan stage 1, 10 Dec 2026): any staff member adds one, for one company or both.
import { NextResponse } from "next/server";
import { recMe, saveTemplate } from "@/lib/recruitment";

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const r = await saveTemplate(me, null, (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
