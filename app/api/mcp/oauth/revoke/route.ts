// Apps development stage 12 (16 Dec 2026): Claude can hand a pass back (RFC 7009). Always answers 200.
import { NextResponse } from "next/server";
import { revokeToken } from "@/lib/devMcp";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const p = new URLSearchParams(await req.text().catch(() => ""));
  await revokeToken(p.get("token") ?? undefined);
  return new NextResponse(null, { status: 200 });
}
