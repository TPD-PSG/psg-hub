// Phone apps stage 6 (9 Dec 2026): suppliers matching what's typed, for Raise a PO.
import { NextRequest, NextResponse } from "next/server";
import { showViewer, findSuppliers } from "@/lib/staffShows";

export const dynamic = "force-dynamic";

async function who() {
  const v = await showViewer();
  if (!v) return { no: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!v.productions) return { no: NextResponse.json({ error: "Your login doesn't have the Productions area" }, { status: 403 }) };
  return { v };
}

export async function GET(req: NextRequest) {
  const w = await who();
  if (w.no) return w.no;
  return NextResponse.json({ suppliers: await findSuppliers(req.nextUrl.searchParams.get("q") ?? "") });
}
