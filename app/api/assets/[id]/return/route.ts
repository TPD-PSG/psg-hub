// Assets stage 3 (15 Dec 2026): it's come back { condition: good | damaged | faulty, notes }.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer, findAsset, forViewer } from "@/lib/assetsServer";
import { issueHistory, returnAsset } from "@/lib/assetIssues";
import { issueError } from "@/lib/assetIssueRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  try { await returnAsset(a.id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v); }
  catch (e) { return issueError(e); }
  const after = await findAsset(String(a.id));
  return NextResponse.json({ asset: after && forViewer(after, v), issues: await issueHistory(a.id) });
}
