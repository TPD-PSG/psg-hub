// Rentals website stage 2 (11 Dec 2026): the website's basket posts here (JSON: from, to, items
// [{ slug, quantity }], name, email, phone, company, show, venue, delivery, deliveryTo, notes,
// offersOptIn, source). It becomes a quote in the rentals space for the office to price. Public, from
// the website's own addresses only; bots are turned away (hidden field, 2-second minimum) and each
// address may send 5 baskets an hour.
import { NextRequest, NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { looksLikeBot } from "@/lib/marketingLeadCore";
import { allowedOrigin } from "@/lib/recruitmentCareers";
import { createWebRequest } from "@/lib/rentalsWeb";
import { parseBasket } from "@/lib/rentalsWebCore";

export const dynamic = "force-dynamic";

function cors(res: NextResponse, origin: string | null) {
  if (origin) { res.headers.set("Access-Control-Allow-Origin", origin); res.headers.set("Vary", "Origin"); }
  res.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  return res;
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), allowedOrigin(req.headers.get("origin")));
}

export async function POST(req: NextRequest) {
  const raw = req.headers.get("origin");
  const origin = allowedOrigin(raw);
  if (raw && !origin) return NextResponse.json({ error: "Requests come through the website's Rentals pages" }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return cors(NextResponse.json({ error: "That didn't come through: please try again" }, { status: 400 }), origin);
  // A bot gets the same reply as a person, so it learns nothing
  if (looksLikeBot(b)) return cors(NextResponse.json({ ok: true, number: null }, { status: 201 }), origin);
  const k = parseBasket(b);
  if ("error" in k) return cors(NextResponse.json({ error: k.error, field: k.field ?? null }, { status: 400 }), origin);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`rentals-request:${ip}`, 5, 3600e3)) return cors(NextResponse.json({ error: "We've had a few requests from you already. Please email us instead." }, { status: 429 }), origin);
  const r = await createWebRequest(k.ok, new URL(req.url).searchParams.get("space"));
  if ("error" in r) return cors(NextResponse.json({ error: r.error, field: "field" in r ? r.field : null }, { status: r.status }), origin);
  return cors(NextResponse.json({ ok: true, number: r.number }, { status: 201 }), origin);
}
