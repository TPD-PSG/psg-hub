// The website's enquiry form posts here (stage 2e, 6 Dec 2026). Public: no sign-in. JSON or a plain
// form post with name, email/phone, organisation, message, page, channel (or utm_source) and
// campaignId, plus brand (a brand id) unless the page's origin is a brand's website. service "events" (with
// eventType, eventDate, guests) also makes an Events enquiry with a draft quote (Events stage 2.6). Bots are turned
// away by a hidden "website" field and a 2-second minimum; each address may send 5 an hour.
import { clientIp } from "@/lib/clientIp";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { leadInput, looksLikeBot } from "@/lib/marketingLeadCore";
import { createLead } from "@/lib/marketingLeads";
import { cleanEnquiry, isEventsEnquiry } from "@/lib/eventsCore";
import { createEnquiry } from "@/lib/eventEnquiries";

export const dynamic = "force-dynamic";

const sent = new Map<string, number[]>();
const hostOf = (u: string | null | undefined) => { try { return u ? new URL(u.includes("://") ? u : `https://${u}`).host.replace(/^www\./, "") : null; } catch { return null; } };

async function brandFor(origin: string | null, asked: number) {
  const brands = await prisma.marketingBrand.findMany({ where: { active: true }, select: { id: true, website: true } });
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
  const found = await brandFor(origin, 0);
  return cors(new NextResponse(null, { status: 204 }), found?.allowed ?? null);
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const type = req.headers.get("content-type") ?? "";
  const b: Record<string, unknown> = type.includes("application/json")
    ? await req.json().catch(() => ({}))
    : Object.fromEntries((await req.formData().catch(() => new FormData())).entries());
  const found = await brandFor(origin, Number(b.brand));
  const allowed = found?.allowed ?? null;
  if (!found) return cors(NextResponse.json({ error: "Which brand is this enquiry for?" }, { status: 400 }), allowed);
  // A bot gets the same reply as a person, so it learns nothing
  if (looksLikeBot(b)) return cors(NextResponse.json({ ok: true }), allowed);
  const ip = clientIp(req.headers);
  const now = Date.now();
  const recent = (sent.get(ip) ?? []).filter(t => now - t < 3600e3);
  if (recent.length >= 5) return cors(NextResponse.json({ error: "Thanks, we've had a few from you already: we'll be in touch" }, { status: 429 }), allowed);
  const r = leadInput(b);
  if ("error" in r) return cors(NextResponse.json({ error: r.error }, { status: 400 }), allowed);
  sent.set(ip, [...recent, now]);
  if (!r.lead.page && req.headers.get("referer")) r.lead.page = req.headers.get("referer")!.slice(0, 300);
  const lead = await createLead(r.lead, { source: "website", brandId: found.brand.id });
  // Events option on the form (Events stage 2.6): it also lands in Events › Enquiries with a draft quote
  if (isEventsEnquiry(b)) {
    const ev = cleanEnquiry({ ...b, page: r.lead.page });
    if ("e" in ev) await createEnquiry(ev.e, { source: "website", leadId: lead.id }).catch(e => console.error("[events enquiry]", e instanceof Error ? e.message : e));
  }
  return cors(NextResponse.json({ ok: true }, { status: 201 }), allowed);
}
