// TWS Hub app (phone apps stage 8): clock yourself in or out on a build, and see who's in.
import { NextResponse } from "next/server";
import { twsViewer, clockView, clock } from "@/lib/twsApp";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function GET(req: Request) {
  const v = await twsViewer(new URL(req.url).searchParams.get("space"));
  if (!v) return none();
  return NextResponse.json(await clockView(v));
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const v = await twsViewer(typeof b.space === "string" ? b.space : null);
  if (!v) return none();
  const r = await clock(v, b.action, b.jobId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await clockView(v));
}
