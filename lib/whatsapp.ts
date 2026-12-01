// WhatsApp messages from the Hub, through Meta's WhatsApp Business Cloud API (1 Dec 2026; setup in
// docs/whatsapp.md). Ready to switch on: nothing is sent until the two settings are on the server,
// an admin has ticked which notifications go by WhatsApp (Hub Settings → WhatsApp), and the person
// has switched it on with their mobile number (My Profile). A monthly limit stops a mistake running
// up a bill. Every message tried is logged, without the number or the text. Never throws.
// Server settings: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, optional WHATSAPP_TEMPLATE (default
// "hub_update") and WHATSAPP_LANGUAGE (default "en_GB").
import { prisma } from "@/lib/prisma";
import { waNumber, templateParams, ukMonthStart } from "@/lib/whatsappRules";
import { isNotifyKind, type NotifyKind } from "@/lib/notifyKinds";

const GRAPH = "https://graph.facebook.com/v21.0";
export const DEFAULT_MONTHLY_CAP = 500;

export const whatsappConfigured = () => !!process.env.WHATSAPP_TOKEN && !!process.env.WHATSAPP_PHONE_NUMBER_ID;

/** Which kinds go by WhatsApp, and the monthly limit (Hub Settings). */
export async function whatsappSettings() {
  const rows = await prisma.setting.findMany({ where: { key: { in: ["whatsapp_kinds", "whatsapp_monthly_cap"] } } });
  const get = (k: string) => rows.find(r => r.key === k)?.value;
  let kinds: NotifyKind[] = [];
  try { const v = JSON.parse(get("whatsapp_kinds") ?? "[]"); if (Array.isArray(v)) kinds = v.filter(isNotifyKind); } catch { /* none */ }
  const cap = Number(get("whatsapp_monthly_cap"));
  return { kinds, cap: Number.isInteger(cap) && cap >= 0 ? cap : DEFAULT_MONTHLY_CAP };
}

async function send(to: string, params: string[]) {
  const res = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: { name: process.env.WHATSAPP_TEMPLATE || "hub_update", language: { code: process.env.WHATSAPP_LANGUAGE || "en_GB" }, components: [{ type: "body", parameters: params.map(text => ({ type: "text", text })) }] },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`WhatsApp said ${res.status}`); // the reply can hold the number, so it isn't logged
}

const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";

/** Send a notification by WhatsApp to the people who've switched it on, if its kind is ticked. Returns how many went. */
export async function whatsappFor(userIds: number[], n: { kind: NotifyKind | "test"; title: string; body?: string | null; link?: string | null }, opts: { force?: boolean } = {}) { // force: the admin's test message
  try {
    if (!whatsappConfigured() || !userIds.length) return 0;
    const settings = await whatsappSettings();
    if (n.kind === "test" ? !opts.force : !settings.kinds.includes(n.kind)) return 0;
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
