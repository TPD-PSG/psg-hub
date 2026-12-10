// Recruitment stage 4 (10 Dec 2026): the applicant's interview booking link. No sign-in: the random
// code is the key, and it shows only this interview's times. POST { slotId } books one; 20 tries an
// hour from one address.
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { bookInterview, publicInterview } from "@/lib/recruitmentRecord";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const i = await publicInterview((await params).code);
  return i ? NextResponse.json(i, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This booking link isn't working any more" }, { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`interview-book:${ip}`, 20, 3600e3)) return NextResponse.json({ error: "Too many tries. Please reply to our email instead." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = await bookInterview((await params).code, Number(b.slotId));
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
