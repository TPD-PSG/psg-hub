// Where Teams sends the PSG Hub app's messages (2 Dec 2026): set as the bot's messaging endpoint in
// Azure. Every request must carry the Bot Framework's signed token for our bot; see lib/teams.ts.
import { NextResponse } from "next/server";
import { handleTeamsActivity } from "@/lib/teams";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const status = await handleTeamsActivity(req.headers.get("authorization"), body).catch(e => { console.error("[teams] message", e instanceof Error ? e.message : e); return 500; });
  return new NextResponse(null, { status });
}
