// Apps development stage 9 (16 Dec 2026): change a renewal, mark it done ({ done: true }: a repeating one moves to its
// next date), or remove it. Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { deleteRenewal, renewalDone, updateRenewal, upkeepView } from "@/lib/devHealth";
import { parseRenewal } from "@/lib/devHealthCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return notFound();
  const by = { id: who.id, name: who.name };
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (b.done === true) {
    const r = await renewalDone(id, by);
    return r ? NextResponse.json({ renewal: r, ...(await upkeepView()) }) : notFound();
  }
  const p = parseRenewal(b, false);
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  if ("appKey" in b) {
    if (typeof b.appKey === "string" && b.appKey) {
      const app = await getDevApp(b.appKey);
      if (!app) return NextResponse.json({ error: "No such app" }, { status: 400 });
      p.patch.appId = app.id;
    } else p.patch.appId = null;
  }
  const r = await updateRenewal(id, p.patch, by);
  return r ? NextResponse.json({ renewal: r, ...(await upkeepView()) }) : notFound();
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return notFound();
  return (await deleteRenewal(id, { id: who.id, name: who.name })) ? NextResponse.json({ ok: true, ...(await upkeepView()) }) : notFound();
}
