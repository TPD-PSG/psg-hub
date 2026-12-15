// Assets stage 2 (15 Dec 2026): each type's checks and how often. PUT { type, checks: [{ kind, label, intervalMonths }] }
// saves one type's list; assets of that type get any new checks.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { checkError, saveTypeChecks, typeChecks } from "@/lib/assetChecks";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json({ checks: await typeChecks() });
}

export async function PUT(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as { type?: unknown; checks?: unknown };
  try { return NextResponse.json({ checks: await saveTypeChecks(String(b.type ?? ""), b.checks, v) }); }
  catch (e) { return checkError(e); }
}
