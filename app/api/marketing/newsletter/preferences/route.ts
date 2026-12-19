// The "Choose which emails you get" link in every newsletter (PSG mailing list stage 1, 19 Dec 2026,
// public: the token in the link is the key). Opening it only shows the choices (so email scanners that
// open links change nothing); Save or Unsubscribe from everything changes them at once.
import { NextRequest, NextResponse } from "next/server";
import { contactForPreferences, preferenceBrands, savePreferences } from "@/lib/marketingEmail";
import { brandIdsOf, plainPage, preferencesPage, PRIVACY_EMAIL } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";
const html = (body: string, status = 200) => new NextResponse(body, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const broken = () => html(plainPage("That link doesn't work", `<p>It may be old or copied wrongly. To change or stop our emails, write to ${PRIVACY_EMAIL}.</p>`), 404);

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  if (t === "test") return html(plainPage("This was a test email", "<p>This link lets each person choose which of our emails they get. Nothing was changed.</p>"));
  const c = await contactForPreferences(t);
  if (!c) return broken();
  return html(preferencesPage({ email: c.email, token: t, ticked: brandIdsOf(c.brandIds), sections: await preferenceBrands(), unsubscribed: !!c.unsubscribedAt }));
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => new FormData());
  const t = String(form.get("t") ?? "");
  const c = await savePreferences(t, form.getAll("b"), form.get("all") === "off");
  if (!c) return broken();
  return html(preferencesPage({ email: c.email, token: t, ticked: brandIdsOf(c.brandIds), sections: await preferenceBrands(), unsubscribed: !!c.unsubscribedAt, saved: true }));
}
