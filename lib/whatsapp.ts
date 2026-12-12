// WhatsApp messages from the Hub, through Meta's WhatsApp Business Cloud API (1 Dec 2026; setup in
// docs/whatsapp.md). Ready to switch on: nothing is sent until the two settings are on the server,
// the notification is one the person gets by WhatsApp, and they've switched WhatsApp on with their
// mobile number (My notifications → Settings). A monthly limit stops a mistake running
// up a bill. Every message tried is logged, without the number or the text. Never throws.
// Which notifications go by WhatsApp is each person's choice (My notifications → Settings, with the
// Hub's defaults in Hub Settings → Notifications); lib/notifyPrefs decides and calls whatsappFor.
// Server settings: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, optional WHATSAPP_TEMPLATE (default
// "hub_update") and WHATSAPP_LANGUAGE (default "en_GB"). Crew availability: optional WHATSAPP_CREW_TEMPLATE
// (default "crew_availability"); replies need WHATSAPP_APP_SECRET and WHATSAPP_VERIFY_TOKEN (see docs/whatsapp.md).
import { prisma } from "@/lib/prisma";
import { waNumber, templateParams, ukMonthStart, crewButtonPayloads, readStopped } from "@/lib/whatsappRules";
import type { NotifyKind } from "@/lib/notifyKinds";

const GRAPH = "https://graph.facebook.com/v21.0";
export const DEFAULT_MONTHLY_CAP = 500;

export const whatsappConfigured = () => !!process.env.WHATSAPP_TOKEN && !!process.env.WHATSAPP_PHONE_NUMBER_ID;

/** The monthly limit (Hub Settings → WhatsApp). */
export async function whatsappSettings() {
  const row = await prisma.setting.findUnique({ where: { key: "whatsapp_monthly_cap" } });
  const cap = Number(row?.value);
  return { cap: row && Number.isInteger(cap) && cap >= 0 ? cap : DEFAULT_MONTHLY_CAP };
}

async function send(to: string, params: string[], template = process.env.WHATSAPP_TEMPLATE || "hub_update", buttons: string[] = []) {
  const components: unknown[] = [{ type: "body", parameters: params.map(text => ({ type: "text", text })) }];
  // Quick-reply buttons: each tap comes back to the Hub with its payload (crew availability, 12 Dec 2026)
  buttons.forEach((payload, index) => components.push({ type: "button", sub_type: "quick_reply", index: String(index), parameters: [{ type: "payload", payload }] }));
  const res = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: { name: template, language: { code: process.env.WHATSAPP_LANGUAGE || "en_GB" }, components },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`WhatsApp said ${res.status}${await metaReason(res)}`);
}

/** Meta's reason for a refusal (code, message, details), with any long run of digits hidden so no phone number is kept. */
async function metaReason(res: Response) {
  try {
    const e = ((await res.json()) as { error?: { code?: number; message?: string; error_data?: { details?: string } } }).error;
    if (!e) return "";
    const text = [e.code ? `(#${e.code})` : "", e.message ?? "", e.error_data?.details ? `: ${e.error_data.details}` : ""].join(" ").replace(/\s+/g, " ").trim();
    return text ? `: ${text.replace(/\+?\d[\d\s-]{6,}\d/g, "…")}`.slice(0, 180) : "";
  } catch { return ""; }
}

const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";

/** Send a notification by WhatsApp to those of these people who've switched WhatsApp on. Returns how many went. */
export async function whatsappFor(userIds: number[], n: { kind: NotifyKind | "test" | "app_invite"; title: string; body?: string | null; link?: string | null }) {
  try {
    if (!whatsappConfigured() || !userIds.length) return 0;
    const settings = await whatsappSettings();
    const people = await prisma.user.findMany({ where: { id: { in: userIds }, whatsappOptIn: true, deactivatedAt: null, mobile: { not: null } }, select: { id: true, mobile: true } });
    if (!people.length) return 0;
    let used = await prisma.whatsAppLog.count({ where: { ok: true, createdAt: { gte: ukMonthStart() } } });
    let sent = 0;
    for (const p of people) {
      const to = waNumber(p.mobile);
      if (!to) continue;
      if (used >= settings.cap) { console.warn("[whatsapp] this month's limit is reached; nothing more is sent until next month"); break; }
      try {
        await send(to, templateParams(n.title, n.body, n.link, origin()));
        await prisma.whatsAppLog.create({ data: { userId: p.id, kind: n.kind, ok: true } });
        used++; sent++;
      } catch (e) {
        await prisma.whatsAppLog.create({ data: { userId: p.id, kind: n.kind, ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "failed" } });
      }
    }
    return sent;
  } catch (e) {
    console.error("[whatsapp]", e instanceof Error ? e.message : e);
    return 0;
  }
}

/** For Hub Settings: set up or not, this month's count, the limit, and the latest failures. */
export async function whatsappStatus() {
  const since = ukMonthStart();
  const [settings, sent, failed, recent, optedIn] = await Promise.all([
    whatsappSettings(),
    prisma.whatsAppLog.count({ where: { ok: true, createdAt: { gte: since } } }),
    prisma.whatsAppLog.count({ where: { ok: false, createdAt: { gte: since } } }),
    prisma.whatsAppLog.findMany({ where: { ok: false }, orderBy: { createdAt: "desc" }, take: 5, select: { kind: true, error: true, createdAt: true } }),
    prisma.user.count({ where: { whatsappOptIn: true, mobile: { not: null }, deactivatedAt: null } }),
  ]);
  return { configured: whatsappConfigured(), ...settings, sentThisMonth: sent, failedThisMonth: failed, recentFailures: recent, optedIn };
}

// ── Crew availability (12 Dec 2026) ──────────────────────────────────────────────────────────
// Crew in the directory have no Hub login, so this goes to the number on their crew record, only when
// the PM ticks "Also send by WhatsApp" on Ask people. Taps on its buttons come back through
// app/api/crew-offer/whatsapp. Same monthly limit and log as the rest (logged without a user).
const STOPPED_KEY = "whatsapp_crew_stopped";

export async function crewStopped() {
  const row = await prisma.setting.findUnique({ where: { key: STOPPED_KEY } });
  return readStopped(row?.value);
}

/** They tapped "Stop WhatsApps": never WhatsApp them again (email and their link still work). */
export async function stopCrewWhatsApp(crewId: number) {
  const list = await crewStopped();
  if (list.includes(crewId)) return;
  const value = JSON.stringify([...list, crewId]);
  await prisma.setting.upsert({ where: { key: STOPPED_KEY }, update: { value }, create: { key: STOPPED_KEY, value } });
}

export type CrewWhatsApp = "sent" | "off" | "no_number" | "stopped" | "limit" | "failed";
/** Send one crew member their availability check. Never throws. */
export async function whatsappCrewOffer(crew: { id: number; phone: string | null }, params: string[], token: string): Promise<CrewWhatsApp> {
  try {
    if (!whatsappConfigured()) return "off";
    const to = waNumber(crew.phone);
    if (!to) return "no_number";
    if ((await crewStopped()).includes(crew.id)) return "stopped";
    const { cap } = await whatsappSettings();
    if (await prisma.whatsAppLog.count({ where: { ok: true, createdAt: { gte: ukMonthStart() } } }) >= cap) return "limit";
    try {
      await send(to, params, process.env.WHATSAPP_CREW_TEMPLATE || "crew_availability", crewButtonPayloads(token, crew.id));
      await prisma.whatsAppLog.create({ data: { kind: "crew_availability", ok: true } });
      return "sent";
    } catch (e) {
      await prisma.whatsAppLog.create({ data: { kind: "crew_availability", ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "failed" } });
      return "failed";
    }
  } catch (e) {
    console.error("[whatsapp] crew", e instanceof Error ? e.message : e);
    return "failed";
  }
}

/** A plain reply inside the 24 hours after someone messaged us (free, no template): thanks for a tap. Never throws. */
export async function whatsappReply(to: string, text: string) {
  try {
    if (!whatsappConfigured()) return;
    const res = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 1000) } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) console.warn(`[whatsapp] reply: WhatsApp said ${res.status}`);
  } catch (e) {
    console.error("[whatsapp] reply", e instanceof Error ? e.message : e);
  }
}
