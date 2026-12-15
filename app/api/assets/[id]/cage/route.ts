// Assets stage 5 (15 Dec 2026): sign a TWS tool out of the cage to yourself (scan its label, press the
// button). A workshop machine checks your induction first. Back in: the asset's return.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer, findAsset, forViewer } from "@/lib/assetsServer";
import { issueHistory } from "@/lib/assetIssues";
import { issueError } from "@/lib/assetIssueRoute";
import { cageSignOut } from "@/lib/assetTws";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  try { await cageSignOut(a.id, v); } catch (e) { return issueError(e); }
  const after = await findAsset(String(a.id));
  return NextResponse.json({ asset: after && forViewer(after, v), issues: await issueHistory(a.id) }, { status: 201 });
}
