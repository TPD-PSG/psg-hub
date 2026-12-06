// The unsubscribe link in every press release (Marketing stage 3d-2, public). Like the newsletter
// one: opening it shows a button (so link scanners don't unsubscribe anyone); pressing it takes the
// journalist off every brand's media list at once.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { unsubscribeMedia } from "@/lib/marketingPress";
import { plainPage, PRIVACY_EMAIL } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";
const page = (title: string, body: string, status = 200) => new NextResponse(plainPage(title, body), { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  if (t === "test") return page("This was a test email", "<p>Nobody was unsubscribed.</p>");
  const c = t ? await prisma.marketingMediaContact.findUnique({ where: { token: t }, select: { email: true, unsubscribedAt: true } }) : null;
  if (!c) return page("That link doesn't work", `<p>It may be copied wrongly. To stop our press releases, write to ${PRIVACY_EMAIL}.</p>`, 404);
  if (c.unsubscribedAt) return page("You're unsubscribed", "<p>You won't get any more of our press releases.</p>");
  return page("Stop our press releases?", `<p>${esc(c.email)} won't get any more press releases from Production Solutions Group or its brands.</p><form method="post"><input type="hidden" name="t" value="${esc(t)}"><button>Unsubscribe</button></form>`);
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => new FormData());
  const t = String(form.get("t") ?? req.nextUrl.searchParams.get("t") ?? "");
  const c = t && t !== "test" ? await unsubscribeMedia(t) : null;
  if (!c) return page("That link doesn't work", `<p>To stop our press releases, write to ${PRIVACY_EMAIL}.</p>`, 404);
  return page("You're unsubscribed", "<p>Done: you won't get any more of our press releases.</p>");
}
