// Invoice matching (Dec 2026): how often the top suggestion had the right budget line, over the last 50.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { matchScope } from "@/lib/invoiceMatch";
import { hitRate } from "@/lib/invoiceMatchCore";

export async function GET() {
  const scope = await matchScope(null);
  if ("error" in scope) return scope.error;
  const log = await prisma.invoiceMatchLog.findMany({
    where: { productionId: { in: scope.productionIds } },
    orderBy: { createdAt: "desc" }, take: 50,
    select: { topLineId: true, chosenLineId: true },
  });
  return NextResponse.json(hitRate(log));
}
