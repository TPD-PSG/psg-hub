// Apps development stage 12 (16 Dec 2026): tells Claude where the PSG Hub connector signs in (RFC 9728). Public.
import { NextResponse } from "next/server";
import { hubOrigin } from "@/lib/devMcp";
import { protectedResource } from "@/lib/devMcpCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json(protectedResource(hubOrigin(req)), { headers: { "cache-control": "public, max-age=3600" } });
}
