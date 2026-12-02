// Download the PSG Hub Teams app (a zip to upload in the Teams admin centre), built for this Hub's
// bot (2 Dec 2026). Needs TEAMS_BOT_APP_ID on the server.
import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { teamsManifest, zip } from "@/lib/teamsRules";
import { teamsAdmin } from "../shared";

export async function GET() {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  const botId = process.env.TEAMS_BOT_APP_ID;
  if (!botId) return NextResponse.json({ error: "Add the bot's app ID to the server settings first (TEAMS_BOT_APP_ID)." }, { status: 409 });
  const hubUrl = (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
  const dir = path.join(process.cwd(), "public", "teams");
  const file = zip([
    { name: "manifest.json", data: Buffer.from(JSON.stringify(teamsManifest({ botId, hubUrl }), null, 2)) },
    { name: "color.png", data: await readFile(path.join(dir, "color.png")) },
    { name: "outline.png", data: await readFile(path.join(dir, "outline.png")) },
  ]);
  return new NextResponse(new Uint8Array(file), { headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="psg-hub-teams.zip"' } });
}
