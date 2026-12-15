// Assets stage 3 (15 Dec 2026): the kit the signed-in person has, and the use policy in force.
import { NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { currentPolicy, kitHeldBy } from "@/lib/assetIssues";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const [kit, policy] = await Promise.all([kitHeldBy(v.userId!), currentPolicy()]);
  return NextResponse.json({ kit, policy: { version: policy.version, text: policy.text, publishedAt: policy.publishedAt } });
}
