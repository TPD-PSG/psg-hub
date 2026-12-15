// Assets stage 7 (15 Dec 2026): what an asset's Repairs, disposal and lost-or-stolen section shows, and
// a route's answer to bad input.
import { prisma } from "@/lib/prisma";
import { financeLevel } from "@/lib/permissions";
import { CareInputError, inWarranty, needsWipe } from "@/lib/assetCareCore";
import { disposalsFor, lossesFor, repairsFor } from "@/lib/assetCare";
import { findAsset, forViewer, type AssetViewer } from "@/lib/assetsServer";

export async function carePanel(assetId: number, v: AssetViewer) {
  const [a, repairs, disposals, losses, u] = await Promise.all([
    findAsset(String(assetId)), repairsFor(assetId), disposalsFor(assetId), lossesFor(assetId),
    prisma.user.findUnique({ where: { id: v.userId ?? 0 }, select: { role: true, permissions: true } }),
  ]);
  return {
    asset: a && forViewer(a, v), repairs, disposals, losses,
    inWarranty: inWarranty(a?.warrantyEnd), needsWipe: needsWipe(a?.type ?? ""),
    isDirector: v.isDirector, isFinance: v.role === "admin" || financeLevel(u?.role, u?.permissions) === "full",
  };
}

export function careError(e: unknown) {
  if (e instanceof CareInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
