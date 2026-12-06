// "Update now" on the SEO tab (stage 2b, admins): read the latest settled week from Search Console.
import { NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { runSeo } from "@/lib/marketingSeo";

export const dynamic = "force-dynamic";

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  try {
    return NextResponse.json(await runSeo());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
