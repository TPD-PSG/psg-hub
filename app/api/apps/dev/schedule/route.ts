// Apps development stage 4 (15 Dec 2026): the dev schedule. GET ?from=YYYY-MM-DD&weeks=n (Apps tick);
// POST puts or changes one app's block in one week, DELETE clears it ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { clearBlock, getDevApp, scheduleFor, setBlock } from "@/lib/devApps";
import { mondayOf, parseBlock } from "@/lib/devAppsCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const q = new URL(req.url).searchParams;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(q.get("from") ?? "") ? q.get("from")! : londonToday();
  const weeks = Math.min(26, Math.max(1, Number(q.get("weeks")) || 12));
  return NextResponse.json(await scheduleFor(from, weeks), { headers: { "cache-control": "no-store" } });
}

async function target(body: unknown) {
  const b = (body ?? {}) as { app?: unknown; weekStart?: unknown };
  const app = typeof b.app === "string" ? await getDevApp(b.app) : null;
  const parsed = parseBlock(body);
  if (!app) return { error: "No such app", status: 404 } as const;
  if ("error" in parsed) return { error: parsed.error, status: 400 } as const;
  if (!parsed.patch.weekStart) return { error: "Say which week", status: 400 } as const;
  return { app, weekStart: mondayOf(parsed.patch.weekStart), patch: parsed.patch };
}

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const t = await target(await req.json().catch(() => null));
  if ("error" in t) return NextResponse.json({ error: t.error }, { status: t.status });
  const { weekStart: _w, ...patch } = t.patch;
  void _w;
  const r = await setBlock(t.app.id, t.weekStart, patch, { id: who.id, name: who.name });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const t = await target(await req.json().catch(() => null));
  if ("error" in t) return NextResponse.json({ error: t.error }, { status: t.status });
  await clearBlock(t.app.id, t.weekStart, { id: who.id, name: who.name });
  return NextResponse.json({ ok: true });
}
