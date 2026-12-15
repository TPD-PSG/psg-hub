// Assets stage 10 (15 Dec 2026): bought through Sage. GET drafts from supplier bills and the assets that
// need their Sage ref; POST { make: { id, type, name, serials, location } } or { dismiss: { id, note } }
// (keepers and admins), or { bookValues: { name, dataUrl } } (Finance: Sage's Fixed Asset Register report).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { dismissDraft, importBookValues, makeFromDraft } from "@/lib/assetSage";
import { reportRows, sageError, sagePage } from "@/lib/assetSageRoute";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json(await sagePage(v));
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as { make?: Record<string, unknown>; dismiss?: Record<string, unknown>; bookValues?: unknown };
  try {
    if (b.make) {
      const ids = await makeFromDraft(Number(b.make.id), b.make, v);
      if (!ids) return NextResponse.json({ error: "Not found" }, { status: 404 });
      return NextResponse.json({ ...(await sagePage(v)), made: ids }, { status: 201 });
    }
    if (b.dismiss) { if (!(await dismissDraft(Number(b.dismiss.id), b.dismiss.note, v))) return NextResponse.json({ error: "Not found" }, { status: 404 }); }
    else if (b.bookValues) return NextResponse.json({ ...(await sagePage(v)), read: await importBookValues(await reportRows(b.bookValues), v) });
    else return NextResponse.json({ error: "Say what to do" }, { status: 400 });
  } catch (e) { return sageError(e); }
  return NextResponse.json(await sagePage(v));
}
