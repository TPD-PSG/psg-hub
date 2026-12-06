// Where Google sends the admin back after allowing Search Console access (Marketing stage 2b). The
// signed state proves the round trip started here, for this admin, in the last 15 minutes.
import { NextRequest, NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { readState } from "@/lib/marketingPostingCore";
import { finishGoogle } from "@/lib/marketingSeo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const back = (msg: string) => NextResponse.redirect(new URL(`/marketing?tab=seo&connect=${encodeURIComponent(msg)}`, req.nextUrl.origin));
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back(`Not connected: ${sp.get("error")}`);
  const st = readState(sp.get("state"));
  if (!st || st.userId !== m.userId || !m.admin || st.platform !== "google") return back("That sign-in link has run out or wasn't started here: press Connect Google again");
  const code = sp.get("code");
  if (!code) return back("Google didn't send a sign-in code: press Connect Google again");
  try {
    return back(await finishGoogle(code, m.userId));
  } catch (e) {
    return back(`Not connected: ${e instanceof Error ? e.message : String(e)}`);
  }
}
