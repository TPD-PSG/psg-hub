// Apps development stage 8 (15 Dec 2026): change or remove one legal document version, decision or price
// (?type=doc|decision|price). Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { deleteDecision, deleteDoc, deletePrice, updateDecision, updateDoc, updatePrice, type DocFile } from "@/lib/devRules";
import { parseDecision, parseDoc, parsePrice } from "@/lib/devRulesCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string; id: string }> };

async function target(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return { error: who.error };
  const { key, id } = await ctx.params;
  const app = await getDevApp(key);
  const n = Number(id);
  if (!app || !Number.isInteger(n) || n < 1) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const type = new URL(req.url).searchParams.get("type");
  if (type !== "doc" && type !== "decision" && type !== "price") return { error: NextResponse.json({ error: "Say what to change" }, { status: 400 }) };
  return { app, id: n, type, by: { id: who.id, name: who.name } };
}
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function PATCH(req: Request, ctx: Ctx) {
  const t = await target(req, ctx);
  if ("error" in t) return t.error;
  let body: Record<string, unknown> = {};
  let file: DocFile | null = null;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Couldn't read the form" }, { status: 400 });
    for (const [k, v] of form.entries()) if (typeof v === "string") body[k] = v;
    const f = form.get("file");
    if (f && typeof f !== "string" && f.size > 0) file = { name: f.name, mime: f.type, buffer: await f.arrayBuffer() };
  } else body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (t.type === "doc") {
    const p = parseDoc(body, false);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    const r = await updateDoc(t.app.id, t.id, p.patch, file, t.by);
    return !r ? notFound() : "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ doc: r });
  }
  if (t.type === "decision") {
    const p = parseDecision(body, false);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    const r = await updateDecision(t.app.id, t.id, p.patch, t.by);
    return r ? NextResponse.json({ decision: r }) : notFound();
  }
  const p = parsePrice(body, false);
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  const r = await updatePrice(t.app.id, t.id, p.patch, t.by);
  return !r ? notFound() : "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ price: r });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const t = await target(req, ctx);
  if ("error" in t) return t.error;
  const ok = t.type === "doc" ? await deleteDoc(t.app.id, t.id, t.by) : t.type === "decision" ? await deleteDecision(t.app.id, t.id, t.by) : await deletePrice(t.app.id, t.id, t.by);
  return ok ? NextResponse.json({ ok: true }) : notFound();
}
