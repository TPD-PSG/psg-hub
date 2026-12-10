// Recruitment stage 6 (10 Dec 2026): the talent-pool "can we keep your details?" link. No sign-in: the random code is the key.
// GET says whose it is; POST { yes: true } keeps them for another period, { yes: false } deletes their details now.
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { agreeToStay, publicStay } from "@/lib/recruitmentPool";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const r = await publicStay((await params).code);
  return r ? NextResponse.json(r, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This link isn't working any more" }, { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`stay:${ip}`, 20, 3600e3)) return NextResponse.json({ error: "Too many tries. Please reply to our email instead." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) ?? {};
  if (typeof b.yes !== "boolean") return NextResponse.json({ error: "Choose yes or no" }, { status: 400 });
  const r = await agreeToStay((await params).code, b.yes);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
