// Assets (15 Dec 2026): one asset, by id or number (what its label holds), with its history.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { issueHistory } from "@/lib/assetIssues";
import { assetViewer, findAsset, forViewer, inputError, updateAsset } from "@/lib/assetsServer";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  const [events, issues] = await Promise.all([
    prisma.assetEvent.findMany({ where: { assetId: a.id }, orderBy: [{ at: "desc" }, { id: "desc" }], take: 200 }),
    issueHistory(a.id),
  ]);
  return NextResponse.json({ asset: forViewer(a, v), events, issues, seeValue: v.seeValue, me: v.userId, canDelete: v.isDirector });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const found = await findAsset((await params).id);
  if (!found) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // Book value comes from Sage, not a form
  delete body.bookValue; delete body.bookValueAt;
  try {
    const a = await updateAsset(found.id, body, v);
    return NextResponse.json({ asset: a && forViewer(a, v) });
  } catch (e) { return inputError(e); }
}

// Delete an asset added by mistake, with its whole history (16 Dec 2026, Toby). Directors only, as
// disposing of one needs a director; kit that's really gone should be disposed of, so its record stays.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  if (!v.isDirector) return NextResponse.json({ error: "Only a director can delete an asset" }, { status: 403 });
  const found = await findAsset((await params).id);
  if (!found) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  if (await prisma.assetIssue.count({ where: { assetId: found.id, returnedAt: null } })) return NextResponse.json({ error: "It's out with someone: book it back in first" }, { status: 400 });
  await prisma.asset.delete({ where: { id: found.id } });
  await audit({ area: "assets", action: "Asset deleted", targetType: "asset", targetId: found.id, label: `${found.number} ${found.name}`.slice(0, 200) });
  return NextResponse.json({ ok: true });
}
