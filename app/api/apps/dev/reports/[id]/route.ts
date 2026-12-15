// Apps development stage 5 (15 Dec 2026): change one report (make a support email a bug, mark urgent, fixed,
// closed, file it under an app) or remove it. "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { deleteReport, updateReport } from "@/lib/devApps";
import { parseReport } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => { const n = Number((await ctx.params).id); return Number.isInteger(n) && n > 0 ? n : null; };

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const parsed = parseReport(await req.json().catch(() => null));
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  const r = await updateReport(id, parsed.patch, { id: who.id, name: who.name });
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ report: r });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  if (!id || !(await deleteReport(id, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
