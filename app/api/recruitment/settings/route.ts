// Recruitment settings (build plan stage 1, 10 Dec 2026): each company's Hub company and named
// approvers (admins change them), and the advert templates.
import { NextResponse } from "next/server";
import { recMe, recSettings, saveCompanies } from "@/lib/recruitment";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  return NextResponse.json(await recSettings(me));
}

export async function PUT(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = await saveCompanies(me, b.companies);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
