// Apps development stage 11 (16 Dec 2026): add Claude's suggestions ({ add: [positions] | "all" }) or discard the
// rest ({ discard: true }). Each added one records that it came from Claude and who approved it.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addSuggestions, discardRun } from "@/lib/devClaude";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (b.discard === true) {
    const r = await discardRun(id, { name: who.name });
    return r ? NextResponse.json({ run: r }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const add = b.add === "all" ? "all" : Array.isArray(b.add) ? b.add.map(Number) : null;
  if (!add) return NextResponse.json({ error: "Pick what to add" }, { status: 400 });
  const r = await addSuggestions(id, add, { id: who.id, name: who.name });
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!("id" in r)) return NextResponse.json(r, { status: 400 });
  return NextResponse.json({ run: r });
}
