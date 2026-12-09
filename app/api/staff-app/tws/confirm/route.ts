// TWS Hub app (phone apps stage 8): confirm days worked. Workshop managers confirm anyone's; a build lead
// (a freelancer too, 9 Dec 2026) confirms their own department's on their builds.
import { NextResponse } from "next/server";
import { twsViewer, confirmList, confirmDays } from "@/lib/twsApp";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function GET(req: Request) {
  const v = await twsViewer(new URL(req.url).searchParams.get("space"));
  if (!v) return none();
  return NextResponse.json(await confirmList(v));
}

export async function PUT(req: Request) {
  const b = await req.json().catch(() => ({}));
  const v = await twsViewer(typeof b.space === "string" ? b.space : null);
  if (!v) return none();
  const r = await confirmDays(v, b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await confirmList(v));
}
