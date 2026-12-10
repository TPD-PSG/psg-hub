// Recruitment stage 3 (10 Dec 2026): emails to applicants (disqualify and general), for one company or
// both. Anyone in Recruitment uses them; admins add and change them.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { emailTemplates, saveEmailTemplate } from "@/lib/recruitmentBoard";

export async function GET() {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  return NextResponse.json({ templates: await emailTemplates(me) });
}

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const r = await saveEmailTemplate(me, null, (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
