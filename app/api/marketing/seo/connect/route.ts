// Connect Google Search Console (stage 2b, admins): GET sends the admin to Google to sign in and allow
// read-only Search Console access; DELETE forgets the connection.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { signState } from "@/lib/marketingPostingCore";
import { googleAuthorizeUrl, googleReady } from "@/lib/marketingSeo";

export const dynamic = "force-dynamic";
const back = (origin: string, msg: string) => NextResponse.redirect(new URL(`/marketing?tab=seo&connect=${encodeURIComponent(msg)}`, origin));

export async function GET(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins connect Google" }, { status: 403 });
  const origin = new URL(req.url).origin;
  if (!googleReady()) return back(origin, "Google isn't set up on the server yet: the Google app details need adding in Railway (see the setup guide)");
  return NextResponse.redirect(googleAuthorizeUrl(signState({ brandId: 0, platform: "google", userId: m.userId, at: Date.now() })));
}

export async function DELETE() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins disconnect Google" }, { status: 403 });
  await prisma.marketingGoogle.deleteMany({ where: { id: 1 } });
  return NextResponse.json({ ok: true });
}
