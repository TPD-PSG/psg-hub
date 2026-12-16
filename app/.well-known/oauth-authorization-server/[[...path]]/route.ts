// Apps development stage 12 (16 Dec 2026): the PSG Hub connector's sign-in details for Claude (RFC 8414). Public.
import { NextResponse } from "next/server";
import { hubOrigin } from "@/lib/devMcp";
import { authServer } from "@/lib/devMcpCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json(authServer(hubOrigin(req)), { headers: { "cache-control": "public, max-age=3600" } });
}
