// Recruitment stage 5 (10 Dec 2026): the person's offer link. No sign-in: the random code is the key.
// GET shows the offer; POST { agree, name, signature } signs, or { decline, note } declines. 20 tries an hour.
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { answerOffer, publicOffer } from "@/lib/recruitmentOffers";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const o = await publicOffer((await params).code);
  return o ? NextResponse.json(o, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This offer link isn't working any more" }, { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`offer-sign:${ip}`, 20, 3600e3)) return NextResponse.json({ error: "Too many tries. Please reply to our email instead." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = await answerOffer((await params).code, b, ip);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
