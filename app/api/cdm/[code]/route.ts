// CDM appointment letters (13 Dec 2026): the signing link, public (the random code is the key). GET the
// letter; POST { agree, name, position?, signature } to sign it.
import { NextResponse } from "next/server";
import { publicLetter, signPublic } from "@/lib/hsCdm";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const l = await publicLetter((await params).code);
  return l ? NextResponse.json(l, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This signing link isn't working any more. Please reply to the email it came in." }, { status: 404 });
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  const out = await signPublic((await params).code, await req.json().catch(() => ({})), ip);
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
  return NextResponse.json(out);
}
