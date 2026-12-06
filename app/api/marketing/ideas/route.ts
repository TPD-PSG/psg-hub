// Post ideas found in the Hub (Marketing stage 1c): what the bot will draft from in the next batch.
// Read-only and no Claude: it's the same search the bot runs, limited to brands this person sees.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser } from "@/lib/marketing";
import { findSources } from "@/lib/marketingBot";
import { SOURCE_LABEL } from "@/lib/marketingBotCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const brands = await prisma.marketingBrand.findMany({ where: brandWhere(m), select: { id: true, name: true, color: true } });
  const seen = new Map(brands.map(b => [b.id, b]));
  const ideas = (await findSources())
    .filter(s => s.type !== "brief" && s.type !== "sent_back" && s.brandId != null && seen.has(s.brandId))
    .map(s => ({ key: s.key, type: s.type, what: SOURCE_LABEL[s.type] ?? s.type, label: s.label, when: s.when, check: s.check ?? null, brand: seen.get(s.brandId!)! }));
  return NextResponse.json(ideas);
}
