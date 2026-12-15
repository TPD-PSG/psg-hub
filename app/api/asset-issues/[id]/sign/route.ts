// Assets stage 3 (15 Dec 2026): the person signs for kit issued to them { signature, agreed }.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { kitHeldBy, signIssue } from "@/lib/assetIssues";
import { issueError } from "@/lib/assetIssueRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  try {
    const assetId = Number.isInteger(id) ? await signIssue(id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v) : null;
    if (!assetId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) { return issueError(e); }
  return NextResponse.json({ kit: await kitHeldBy(v.userId!) });
}
