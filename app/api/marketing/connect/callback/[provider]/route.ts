// Where LinkedIn and Meta send the admin back after signing in (Marketing stage 1e). The signed
// state proves the round trip started here, for this person and brand, in the last 15 minutes.
import { NextRequest, NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { finishConnect } from "@/lib/marketingPosting";
import { isDirect, readState } from "@/lib/marketingPostingCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const back = (msg: string) => NextResponse.redirect(new URL(`/marketing?tab=brands&connect=${encodeURIComponent(msg)}`, req.nextUrl.origin));
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const provider = (await params).provider;
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back(`Not connected: ${sp.get("error_description") ?? sp.get("error")}`);
  const st = readState(sp.get("state"));
  if (!st || st.userId !== m.userId || !m.admin || !isDirect(st.platform) || (provider === "linkedin") !== (st.platform === "linkedin")) return back("That sign-in link has run out or wasn't started here: press Connect again");
  const code = sp.get("code");
  if (!code) return back("The platform didn't send a sign-in code: press Connect again");
  try {
    return back(await finishConnect(st.platform, st.brandId, code, m.userId));
  } catch (e) {
    return back(`Not connected: ${e instanceof Error ? e.message : String(e)}`);
  }
}
