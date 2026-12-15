// Assets stage 8 (15 Dec 2026): what the Out on shows page loads, and a route's answer to bad input.
import { prisma } from "@/lib/prisma";
import { OutInputError } from "@/lib/assetOutsCore";
import { outList } from "@/lib/assetOuts";
import { movesList } from "@/lib/assetMoves";
import type { AssetViewer } from "@/lib/assetsServer";

export async function outPage(v: AssetViewer, productionId?: number) {
  const [out, shows, products, moves] = await Promise.all([
    outList({ productionId, withBack: !!productionId }),
    prisma.production.findMany({ where: { archived: false }, orderBy: [{ startDate: "desc" }, { name: "asc" }], take: 300, select: { id: true, name: true, startDate: true, endDate: true } }),
    prisma.rentalProduct.findMany({ where: { archived: false }, orderBy: { name: "asc" }, take: 3000, select: { id: true, name: true, entityId: true } }),
    movesList(v),
  ]);
  return { out, shows, products, moves };
}

export function outError(e: unknown) {
  if (e instanceof OutInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
