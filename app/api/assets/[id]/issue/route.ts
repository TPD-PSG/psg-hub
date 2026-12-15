// Assets stage 3 (15 Dec 2026): issue an asset to a person { userId | personName, handOn, dueBack, notes,
// signature, agreed }. Signed now on this screen, or later by them in the Hub.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer, findAsset, forViewer } from "@/lib/assetsServer";
import { issueAsset, issueHistory } from "@/lib/assetIssues";
import { issueError } from "@/lib/assetIssueRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  try { await issueAsset(a.id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v); }
  catch (e) { return issueError(e); }
  const after = await findAsset(String(a.id));
  return NextResponse.json({ asset: after && forViewer(after, v), issues: await issueHistory(a.id) }, { status: 201 });
}
