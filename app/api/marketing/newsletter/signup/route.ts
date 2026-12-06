// The website's newsletter sign-up (Marketing stage 3a): public. JSON or a form post with email, name
// and brand (a brand id) unless the page's origin is a brand's website. A confirm email is sent; only
// after they click it do they get newsletters (double opt-in). Bots are turned away like the enquiry
// form: the hidden "website" field and a 2-second minimum; each address may send 5 an hour.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { looksLikeBot } from "@/lib/marketingLeadCore";
import { signUp } from "@/lib/marketingEmail";
import { plainPage } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";
const sent = new Map<string, number[]>();
const hostOf = (u: string | null | undefined) => { try { return u ? new URL(u.includes("://") ? u : `https://${u}`).host.replace(/^www\./, "") : null; } catch { return null; } };

async function brandFor(origin: string | null, asked: number) {
  const brands = await prisma.marketingBrand.findMany({ where: { active: true }, select: { id: true, name: true, website: true } });
  const host = hostOf(origin);
  const byOrigin = host ? brands.find(b => hostOf(b.website) === host) : undefined;
  if (byOrigin) return { brand: byOrigin, allowed: origin };
  const byId = brands.find(b => b.id === asked);
  return byId ? { brand: byId, allowed: null } : null;
}
function cors(res: NextResponse, origin: string | null) {
  if (origin) { res.headers.set("Access-Control-Allow-Origin", origin); res.headers.set("Vary", "Origin"); }
  res.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  return res;
}
export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin");
  return cors(new NextResponse(null, { status: 204 }), (await brandFor(origin, 0))?.allowed ?? null);
}
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const type = req.headers.get("content-type") ?? "";
  const json = type.includes("application/json");
  const b: Record<string, unknown> = json ? await req.json().catch(() => ({})) : Object.fromEntries((await req.formData().catch(() => new FormData())).entries());
  const res = await answer(req, origin, b);
  if (json) return res;
  // A plain form on a website: the visitor sees a page, not JSON
  const x = await res.clone().json().catch(() => ({}));
  const page = res.ok ? plainPage("Nearly there", "<p>Check your email and click the link to confirm. Until then you won't get anything from us.</p>") : plainPage("That didn't work", `<p>${String(x.error ?? "Please try again.").replace(/[<>&"]/g, "")}</p>`);
  return new NextResponse(page, { status: res.status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function answer(req: NextRequest, origin: string | null, b: Record<string, unknown>) {
  const found = await brandFor(origin, Number(b.brand));
  const allowed = found?.allowed ?? null;
  if (!found) return cors(NextResponse.json({ error: "Which brand's emails?" }, { status: 400 }), allowed);
  if (looksLikeBot(b)) return cors(NextResponse.json({ ok: true }), allowed);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (sent.get(ip) ?? []).filter(t => now - t < 3600e3);
  if (recent.length >= 5) return cors(NextResponse.json({ error: "Thanks, we've had a few from you already" }, { status: 429 }), allowed);
  sent.set(ip, [...recent, now]);
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 120) : null;
  const r = await signUp(b.email, name, found.brand);
  if (!r.ok) return cors(NextResponse.json({ error: r.error }, { status: 400 }), allowed);
  return cors(NextResponse.json({ ok: true, message: "Nearly there: check your email and click the link to confirm." }, { status: 201 }), allowed);
}
