// Apps development stage 2 (15 Dec 2026): bring the app's old Whiteboard roadmap in (once; "Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { moveWhiteboardIn } from "@/lib/devApps";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const r = await moveWhiteboardIn((await ctx.params).key, { id: who.id, name: who.name });
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.error === "No such app" ? 404 : 409 }) : NextResponse.json(r);
}
