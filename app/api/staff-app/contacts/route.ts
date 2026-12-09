// Phone apps stage 7 (9 Dec 2026): one contacts search with phone numbers, for Call from the app.
import { NextRequest, NextResponse } from "next/server";
import { officeViewer, searchContacts } from "@/lib/staffOffice";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await officeViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await searchContacts(v, req.nextUrl.searchParams.get("q") ?? ""));
}
