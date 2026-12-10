// Recruitment stage 5 (10 Dec 2026): a referee's link. No sign-in: the random code is the key.
// GET says who it's for; POST { name, dates, role, rehire, text } gives the reference. 20 tries an hour.
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { giveReference, publicReference } from "@/lib/recruitmentOffers";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const r = await publicReference((await params).code);
  return r ? NextResponse.json(r, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This reference link isn't working any more" }, { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`reference:${ip}`, 20, 3600e3)) return NextResponse.json({ error: "Too many tries. Please reply to our email instead." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = await giveReference((await params).code, b);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
