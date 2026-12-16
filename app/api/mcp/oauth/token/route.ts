// Apps development stage 12 (16 Dec 2026): Claude swaps its one-time code (or refresh token) for a pass. Public:
// the code, its PKCE verifier or the refresh token is the key.
import { NextResponse } from "next/server";
import { tokenRequest } from "@/lib/devMcp";

export const dynamic = "force-dynamic";

async function formOf(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const j = await req.json().catch(() => null);
    return j && typeof j === "object" ? Object.fromEntries(Object.entries(j).filter(([, v]) => typeof v === "string")) as Record<string, string> : {};
  }
  const p = new URLSearchParams(await req.text().catch(() => ""));
  return Object.fromEntries(p.entries());
}

export async function POST(req: Request) {
  const r = await tokenRequest(await formOf(req));
  return NextResponse.json(r.body, { status: r.status, headers: { "cache-control": "no-store", pragma: "no-cache" } });
}
