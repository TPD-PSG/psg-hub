// Apps development stage 8 (15 Dec 2026): an app's Rules and brand. GET with the Apps tick; POST (a legal document
// version, a decision or a price) needs "Can act in the apps". A document may come as a form with its file.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { addDecision, addDoc, addPrice, rulesFor, type DocFile } from "@/lib/devRules";
import { parseDecision, parseDoc, parsePrice } from "@/lib/devRulesCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json(await rulesFor(app.id), { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  let body: Record<string, unknown> = {};
  let file: DocFile | null = null;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Couldn't read the form" }, { status: 400 });
    for (const [k, v] of form.entries()) if (typeof v === "string") body[k] = v;
    const f = form.get("file");
    if (f && typeof f !== "string" && f.size > 0) file = { name: f.name, mime: f.type, buffer: await f.arrayBuffer() };
  } else body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const by = { id: who.id, name: who.name };
  if (body.type === "doc") {
    const p = parseDoc(body, true);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    const r = await addDoc(app.id, p.patch, file, by);
    return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ doc: r }, { status: 201 });
  }
  if (body.type === "decision") {
    const p = parseDecision(body, true);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    return NextResponse.json({ decision: await addDecision(app.id, p.patch, by) }, { status: 201 });
  }
  if (body.type === "price") {
    const p = parsePrice(body, true);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    return NextResponse.json({ price: await addPrice(app.id, p.patch, by) }, { status: 201 });
  }
  return NextResponse.json({ error: "Say what to add" }, { status: 400 });
}
