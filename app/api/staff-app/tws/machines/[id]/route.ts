// TWS Hub app (phone apps stage 8): a machine's operator pre-use check. POST records one (anyone inducted;
// a fail takes it out of use). PUT sets it up: { lines, every: "day" | "week" | null } (workshop staff).
import { NextResponse } from "next/server";
import { twsViewer, recordUseCheck, setUseCheck } from "@/lib/twsApp";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await req.json().catch(() => ({}));
  const v = await twsViewer(typeof b.space === "string" ? b.space : null);
  if (!v) return none();
  const r = await recordUseCheck(v, Number((await params).id), b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await req.json().catch(() => ({}));
  const v = await twsViewer(typeof b.space === "string" ? b.space : null);
  if (!v) return none();
  const r = await setUseCheck(v, Number((await params).id), b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
