// The confirm link in the sign-up email (Marketing stage 3a, public).
import { NextRequest, NextResponse } from "next/server";
import { confirm } from "@/lib/marketingEmail";
import { plainPage, PRIVACY_EMAIL } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";
const page = (title: string, body: string, status = 200) => new NextResponse(plainPage(title, body), { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

export async function GET(req: NextRequest) {
  const c = await confirm(req.nextUrl.searchParams.get("t") ?? "");
  if (!c) return page("That link doesn't work", "<p>It may be old or copied wrongly. Sign up again on the website.</p>", 404);
  return page("You're signed up", `<p>Thanks: you'll get our emails now. Every email has a link to stop them.</p><p style="color:#5f626a;font-size:13px">Privacy questions: ${PRIVACY_EMAIL}</p>`);
}
