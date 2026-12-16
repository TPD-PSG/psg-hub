// Apps development stage 12 (16 Dec 2026): Allow (or Don't allow) on the connect page. Signed in with the Apps
// tick; makes a one-time code and says where to send you back to Claude.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { clientFor, makeCode } from "@/lib/devMcp";
import { backToClient, parseAuthorize } from "@/lib/devMcpCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const q = Object.fromEntries(Object.entries(b ?? {}).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const a = parseAuthorize(q);
  if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
  if (!(await clientFor(a.clientId, a.redirectUri))) return NextResponse.json({ error: "This connection link has run out. Start again from Claude." }, { status: 400 });
  if (b?.allow !== true) return NextResponse.json({ redirect: backToClient(a.redirectUri, { error: "access_denied", state: a.state }) });
  const code = await makeCode(a, who.id);
  if (typeof code !== "string") return NextResponse.json(code, { status: 403 });
  return NextResponse.json({ redirect: backToClient(a.redirectUri, { code, state: a.state }) }, { headers: { "cache-control": "no-store" } });
}
