// Assets stage 9 (15 Dec 2026): one stock check. GET the round; POST { scan: { number, location, moveHere } }
// (any staff), { close: true } (admins and keepers) or { found: assetId } (after it's closed).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { canRunCount, closeCount, countView, foundAfter, scanInCount } from "@/lib/assetCount";
import { countError } from "@/lib/assetCountRoute";

export const dynamic = "force-dynamic";

async function idOf(params: Promise<{ cid: string }>) { const n = Number((await params).cid); return Number.isInteger(n) ? n : 0; }

export async function GET(_req: NextRequest, { params }: { params: Promise<{ cid: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const d = await countView(await idOf(params));
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...d, canRun: await canRunCount(v) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ cid: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = await idOf(params);
  const b = (await req.json().catch(() => ({}))) as { scan?: Record<string, unknown>; close?: unknown; found?: unknown };
  try {
    if (b.scan) {
      const r = await scanInCount(id, b.scan, v);
      if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
      return NextResponse.json({ scan: r });
    }
    if (b.close === true) { if (!(await closeCount(id, v))) return NextResponse.json({ error: "Not found" }, { status: 404 }); }
    else if (typeof b.found === "number") { if (!(await foundAfter(id, b.found, v))) return NextResponse.json({ error: "Not found" }, { status: 404 }); }
    else return NextResponse.json({ error: "Say what to do" }, { status: 400 });
  } catch (e) { return countError(e); }
  const d = await countView(id);
  return NextResponse.json({ ...d, canRun: await canRunCount(v) });
}
