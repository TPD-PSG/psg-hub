// Apps development stage 4 (15 Dec 2026): change a Hub notice, or take it down ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { cancelNotice, saveNotice } from "@/lib/devApps";
import { parseNotice } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = parseNotice(await req.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const n = await saveNotice(id, parsed.patch, { id: who.id, name: who.name });
  if (!n) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return "error" in n ? NextResponse.json(n, { status: 400 }) : NextResponse.json({ notice: n });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || !(await cancelNotice(id, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
