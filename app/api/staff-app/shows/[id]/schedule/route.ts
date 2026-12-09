// Phone apps stage 6 (9 Dec 2026): a show's schedule and call sheets. Making and sending a sheet use the Hub's own routes.
import { NextRequest, NextResponse } from "next/server";
import { showViewer, showSchedule } from "@/lib/staffShows";

export const dynamic = "force-dynamic";

const out = (r: object) => ("error" in r && "status" in r ? NextResponse.json({ error: r.error }, { status: r.status as number }) : NextResponse.json(r));
async function who() {
  const v = await showViewer();
  if (!v) return { no: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!v.productions) return { no: NextResponse.json({ error: "Your login doesn't have the Productions area" }, { status: 403 }) };
  return { v };
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who();
  if (w.no) return w.no;
  return out(await showSchedule(w.v, Number((await params).id)));
}
