// Recruitment stage 5 (10 Dec 2026): the new starter form link. No sign-in: the random code is the key.
// GET shows the form and the policies to sign; POST sends it once (bank and NI are sealed). 20 tries an hour.
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { publicStarter, submitStarter } from "@/lib/recruitmentOffers";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const s = await publicStarter((await params).code);
  return s ? NextResponse.json(s, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This link isn't working any more" }, { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`starter-form:${ip}`, 20, 3600e3)) return NextResponse.json({ error: "Too many tries. Please reply to our email instead." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = await submitStarter((await params).code, b);
  return "error" in r ? NextResponse.json({ error: r.error, field: (r as { field?: string }).field }, { status: r.status }) : NextResponse.json(r);
}
