// The unsubscribe link in every newsletter (Marketing stage 3a, public). Opening it shows a button
// (so email scanners that open links don't unsubscribe people by mistake); pressing it unsubscribes
// at once, from every brand.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { unsubscribe } from "@/lib/marketingEmail";
import { plainPage, PRIVACY_EMAIL } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";
const page = (title: string, body: string, status = 200) => new NextResponse(plainPage(title, body), { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  if (t === "test") return page("This was a test email", "<p>Nobody was unsubscribed.</p>");
  const c = await prisma.marketingContact.findUnique({ where: { token: t }, select: { email: true, unsubscribedAt: true } });
  if (!c) return page("That link doesn't work", `<p>It may be copied wrongly. To stop our emails, write to ${PRIVACY_EMAIL}.</p>`, 404);
  if (c.unsubscribedAt) return page("You're unsubscribed", "<p>You won't get any more of our emails.</p>");
  return page("Stop our emails?", `<p>${esc(c.email)} won't get any more marketing emails from Production Solutions Group or its brands.</p><form method="post"><input type="hidden" name="t" value="${esc(t)}"><button>Unsubscribe</button></form><p style="font-size:14px">Or <a href="/api/marketing/newsletter/preferences?t=${encodeURIComponent(t)}">choose which emails you get</a> instead.</p>`);
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => new FormData());
  const t = String(form.get("t") ?? req.nextUrl.searchParams.get("t") ?? "");
  const c = await unsubscribe(t);
  if (!c) return page("That link doesn't work", `<p>To stop our emails, write to ${PRIVACY_EMAIL}.</p>`, 404);
  return page("You're unsubscribed", "<p>Done: you won't get any more of our emails.</p>");
}
