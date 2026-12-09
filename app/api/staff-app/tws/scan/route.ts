// TWS Hub app (phone apps stage 8): what a scanned label is (a build piece or a stored piece).
import { NextResponse } from "next/server";
import { twsViewer, scanned } from "@/lib/twsApp";
import { parseScan } from "@/lib/twsAppCore";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const v = await twsViewer(typeof b.space === "string" ? b.space : null);
  if (!v) return none();
  const s = parseScan(b.code);
  if (!s) return NextResponse.json({ error: "That isn't a TWS piece label" }, { status: 400 });
  const r = await scanned(v, s);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
