// Assets stage 5 (15 Dec 2026): the workshop machine an asset is: who's inducted, its safety checks and
// whether you can use it. PUT { machineId | null } links it (or unlinks it).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer, findAsset } from "@/lib/assetsServer";
import { issueError } from "@/lib/assetIssueRoute";
import { linkMachine, machinePanel } from "@/lib/assetTws";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  return NextResponse.json(await machinePanel(a.id, v.userId));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { machineId?: unknown };
  const id = b.machineId == null || b.machineId === "" ? null : Number(b.machineId);
  if (id !== null && !Number.isInteger(id)) return NextResponse.json({ error: "Pick a machine" }, { status: 400 });
  try { await linkMachine(a.id, id, v); } catch (e) { return issueError(e); }
  return NextResponse.json(await machinePanel(a.id, v.userId));
}
