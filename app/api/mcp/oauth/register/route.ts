// Apps development stage 12 (16 Dec 2026): Claude registers itself before asking you to sign in (RFC 7591).
// Public, but only Claude's own return addresses are taken, and at most 10 a hour from one address.
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { registerClient } from "@/lib/devMcp";
import { clientIp } from "@/lib/clientIp";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const r = await registerClient(await req.json().catch(() => null), clientIp(await headers()));
  return NextResponse.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });
}
