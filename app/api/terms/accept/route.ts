// The signed-in person agrees to the current terms ({ version }).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { acceptTerms } from "@/lib/terms";

export async function POST(req: Request) {
  const u = (await auth())?.user as { id?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { version } = await req.json().catch(() => ({}));
  const r = await acceptTerms(Number(u.id), Number(version), "visit");
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ ok: true });
}
