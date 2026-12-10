// Recruitment stage 5 (10 Dec 2026): each company's offer letter and contract templates, and the
// policies new starters sign. POST { what: template | policy, id?, delete?, … }.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { deleteDocTemplate, deletePolicy, docSettings, saveDocTemplate, savePolicy } from "@/lib/recruitmentOffers";

export async function GET() {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  return NextResponse.json(await docSettings(me));
}

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const id = Number(b.id) || null;
  const r = b.what === "policy"
    ? b.delete && id ? await deletePolicy(me, id) : await savePolicy(me, id, b)
    : b.delete && id ? await deleteDocTemplate(me, id) : await saveDocTemplate(me, id, b);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
