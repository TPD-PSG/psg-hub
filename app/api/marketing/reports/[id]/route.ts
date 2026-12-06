// One marketing report's figures (stage 2a), for the Reports tab.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (m.limit !== null) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await prisma.marketingReport.findUnique({ where: { id: Number((await ctx.params).id) || 0 } });
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ id: r.id, sentAt: r.sentAt, sentTo: r.sentTo, ...JSON.parse(r.data) });
}
