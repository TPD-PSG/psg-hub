// Phone apps stage 6 (9 Dec 2026): the Shows tab, each show with how its budget stands and what's next.
import { NextResponse } from "next/server";
import { showViewer, showsList } from "@/lib/staffShows";

export const dynamic = "force-dynamic";

async function who() {
  const v = await showViewer();
  if (!v) return { no: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!v.productions) return { no: NextResponse.json({ error: "Your login doesn't have the Productions area" }, { status: 403 }) };
  return { v };
}

export async function GET() {
  const w = await who();
  if (w.no) return w.no;
  return NextResponse.json(await showsList(w.v));
}
