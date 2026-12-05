// Microsoft Teams (2 Dec 2026; setup in docs/teams.md). Two ways:
// - To a person: the "PSG Hub" Teams app (a bot) messages them, with a button to open the Hub. They're
//   connected when the app is installed in their Teams: Teams tells /api/teams/messages, which matches
//   them to their Hub account by email. Then whatever they tick "Teams" for in My notifications comes.
// - To a channel: a Teams Workflows webhook per channel, with the notifications an admin ticked for it.
// Nothing is sent until the server settings are there (TEAMS_BOT_APP_ID, TEAMS_BOT_APP_SECRET, and the
// AZURE_TENANT_ID the Hub's email already uses). Every message is logged without its text. Never throws.
import { prisma } from "@/lib/prisma";
import type { NotifyKind } from "@/lib/notifyKinds";
import { hubCard, botMessage, channelPayload, isServiceUrl, isWebhookUrl, verifyBotToken, type Jwk } from "@/lib/teamsRules";

export const teamsConfigured = () => !!(process.env.TEAMS_BOT_APP_ID && process.env.TEAMS_BOT_APP_SECRET && process.env.AZURE_TENANT_ID);
const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
type Note = { kind: NotifyKind | "test"; title: string; body?: string | null; link?: string | null };

// ── The bot's sign-in to the Bot Framework (cached until just before it runs out) ─────────────
// A bot made in the Teams Developer Portal (what PSG uses: no Azure subscription needed) is usually
// multi-tenant, so it signs in through the Bot Framework's own tenant; a single-tenant bot signs in
// through ours. The Hub tries TEAMS_BOT_TENANT if set, then the Bot Framework's, then ours, and keeps
// whichever Teams accepts. Messages still only go to and come from our own Teams.
const botTenants = () => [...new Set([process.env.TEAMS_BOT_TENANT, "botframework.com", process.env.AZURE_TENANT_ID].filter((x): x is string => !!x))];
let tenantAt = 0;
let token: { value: string; until: number; tenant: string } | null = null;
async function botToken() {
  if (token && token.until > Date.now()) return token.value;
  const list = botTenants();
  let last = "";
  for (let i = 0; i < list.length; i++) {
    const tenant = list[(tenantAt + i) % list.length];
    const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.TEAMS_BOT_APP_ID!, client_secret: process.env.TEAMS_BOT_APP_SECRET!, scope: "https://api.botframework.com/.default" }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) { last = `Teams sign-in said ${res.status}`; console.error(`[teams] sign-in via ${tenant === "botframework.com" ? "Bot Framework" : "our tenant"}: ${res.status}`); continue; } // the reply isn't logged
    const d = await res.json() as { access_token: string; expires_in: number };
    tenantAt = (tenantAt + i) % list.length;
    token = { value: d.access_token, until: Date.now() + (d.expires_in - 300) * 1000, tenant };
    return token.value;
  }
  throw new Error(last || "Teams sign-in failed");
}

async function botCall(serviceUrl: string, path: string, init: { method?: string; body?: object } = {}, retried = false): Promise<unknown> {
  if (!isServiceUrl(serviceUrl)) throw new Error("Teams service link isn't Microsoft's");
  const res = await fetch(`${serviceUrl.replace(/\/?$/, "/")}${path}`, {
    method: init.method ?? "GET", headers: { Authorization: `Bearer ${await botToken()}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined, signal: AbortSignal.timeout(15_000),
  });
  if ((res.status === 401 || res.status === 403) && !retried && botTenants().length > 1) {
    // Signed in through the wrong tenant for this bot: try the next one once
    console.error(`[teams] Teams said ${res.status} with a ${token?.tenant === "botframework.com" ? "Bot Framework" : "tenant"} sign-in; trying the other`);
    tenantAt = (tenantAt + 1) % botTenants().length; token = null;
    return botCall(serviceUrl, path, init, true);
  }
  if (!res.ok) throw new Error(`Teams said ${res.status}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

/** Message these people in Teams, if they're connected. Returns how many went. */
export async function teamsFor(userIds: number[], n: Note) {
  try {
    if (!teamsConfigured() || !userIds.length) return 0;
    const people = await prisma.user.findMany({ where: { id: { in: userIds }, deactivatedAt: null, teamsConversationId: { not: null } }, select: { id: true, teamsConversationId: true, teamsServiceUrl: true } });
    let sent = 0;
    for (const p of people) {
      try {
        await botCall(p.teamsServiceUrl!, `v3/conversations/${encodeURIComponent(p.teamsConversationId!)}/activities`, { method: "POST", body: botMessage(hubCard(n, origin()), n.title) });
        await prisma.teamsLog.create({ data: { userId: p.id, kind: n.kind, ok: true } });
        sent++;
      } catch (e) {
        await prisma.teamsLog.create({ data: { userId: p.id, kind: n.kind, ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "failed" } });
      }
    }
    return sent;
  } catch (e) {
    console.error("[teams]", e instanceof Error ? e.message : e);
    return 0;
  }
}

/** Post to one channel's webhook. */
async function post(channel: { id: number; webhookUrl: string }, n: Note) {
  try {
    if (!isWebhookUrl(channel.webhookUrl)) throw new Error("not a Teams webhook link");
    const res = await fetch(channel.webhookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(channelPayload(hubCard(n, origin()))), signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Teams said ${res.status}`);
    await prisma.teamsChannel.update({ where: { id: channel.id }, data: { lastPostedAt: new Date(), lastError: null } });
    await prisma.teamsLog.create({ data: { channelId: channel.id, kind: n.kind, ok: true } });
    return true;
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 200) : "failed";
    await prisma.teamsChannel.update({ where: { id: channel.id }, data: { lastError: error } }).catch(() => {});
    await prisma.teamsLog.create({ data: { channelId: channel.id, kind: n.kind, ok: false, error } }).catch(() => {});
    return false;
  }
}

/** Post each notification to the channels that have its kind ticked. (Doesn't need the bot set up.) */
export async function postToChannels(events: Note[]) {
  if (!events.length) return 0;
  const channels = await prisma.teamsChannel.findMany({ where: { active: true } });
  let sent = 0;
  for (const c of channels) {
    let kinds: string[] = [];
    try { kinds = JSON.parse(c.kinds); } catch { /* none */ }
    for (const n of events) if (kinds.includes(n.kind) && await post(c, n)) sent++;
  }
  return sent;
}
export const testChannel = (c: { id: number; webhookUrl: string }) => post(c, { kind: "test", title: "Test from the PSG Hub", body: "This channel will get the notifications ticked for it in Hub Settings.", link: "/admin/settings" });

// ── Messages from Teams to the Hub (the app being installed, or someone writing to it) ────────
let keys: { list: Jwk[]; until: number; at: number } | null = null;
async function botKeys(refresh = false) {
  // A token with a key we don't know: fetch Microsoft's keys again, but at most every 5 minutes, so
  // junk tokens can't make the Hub fetch them on every call (round 4 audit)
  if (keys && (refresh ? Date.now() - keys.at < 5 * 60_000 : keys.until > Date.now())) return keys.list;
  const conf = await (await fetch("https://login.botframework.com/v1/.well-known/openidconfiguration", { signal: AbortSignal.timeout(15_000) })).json() as { jwks_uri: string };
  if (!/^https:\/\/login\.botframework\.com\//.test(conf.jwks_uri)) throw new Error("unexpected keys link");
  const d = await (await fetch(conf.jwks_uri, { signal: AbortSignal.timeout(15_000) })).json() as { keys: Jwk[] };
  keys = { list: d.keys, until: Date.now() + 24 * 3600_000, at: Date.now() };
  return keys.list;
}

type Activity = {
  type?: string; action?: string; serviceUrl?: string; text?: string;
  from?: { id?: string; aadObjectId?: string }; recipient?: { id?: string };
  conversation?: { id?: string; conversationType?: string; tenantId?: string };
  channelData?: { tenant?: { id?: string } };
  membersAdded?: { id?: string }[];
};

/** Handle a message from Teams. Returns an HTTP status. */
export async function handleTeamsActivity(authHeader: string | null, a: Activity): Promise<number> {
  if (!teamsConfigured()) return 503;
  const serviceUrl = a.serviceUrl ?? "";
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authHeader ?? "")) return 401; // not a token at all: no need to fetch keys
  let check = verifyBotToken(authHeader, { keys: await botKeys(), appId: process.env.TEAMS_BOT_APP_ID!, serviceUrl });
  if (!check.ok && check.reason === "unknown key") { check = verifyBotToken(authHeader, { keys: await botKeys(true), appId: process.env.TEAMS_BOT_APP_ID!, serviceUrl }); }
  if (!check.ok) return 401;
  if (!isServiceUrl(serviceUrl)) return 400;
  const tenant = a.channelData?.tenant?.id ?? a.conversation?.tenantId;
  if (tenant !== process.env.AZURE_TENANT_ID) return 403; // only our own organisation's Teams
  if (a.conversation?.conversationType !== "personal" || !a.conversation.id) return 200; // only one-to-one chats

  const convId = a.conversation.id;
  const removed = a.type === "installationUpdate" && a.action?.startsWith("remove");
  if (removed) { await prisma.user.updateMany({ where: { teamsConversationId: convId }, data: { teamsConversationId: null, teamsServiceUrl: null, teamsLinkedAt: null } }); return 200; }
  const userTeamsId = a.from?.id && a.from.id !== a.recipient?.id ? a.from.id : a.membersAdded?.find(m => m.id && m.id !== a.recipient?.id)?.id;
  if (!userTeamsId) return 200;

  // Who is it? Teams tells us their email.
  const member = await botCall(serviceUrl, `v3/conversations/${encodeURIComponent(convId)}/members/${encodeURIComponent(userTeamsId)}`).catch(e => { console.error("[teams] looking up who it is:", e instanceof Error ? e.message : e); return null; }) as { email?: string; userPrincipalName?: string } | null;
  const emails = [member?.email, member?.userPrincipalName].filter((x): x is string => !!x).map(x => x.toLowerCase());
  const user = emails.length ? await prisma.user.findFirst({ where: { email: { in: emails }, deactivatedAt: null }, select: { id: true, name: true, teamsConversationId: true } }) : null;
  const reply = (text: string) => botCall(serviceUrl, `v3/conversations/${encodeURIComponent(convId)}/activities`, { method: "POST", body: { type: "message", text } }).catch(e => { console.error("[teams] reply:", e instanceof Error ? e.message : e); return null; });
  if (!user) { await reply(`I couldn't find a PSG Hub account for ${emails[0] ?? "you"}. Ask a Hub admin to add you with that email address.`); return 200; }
  const isNew = user.teamsConversationId !== convId;
  await prisma.user.update({ where: { id: user.id }, data: { teamsConversationId: convId, teamsServiceUrl: serviceUrl, teamsLinkedAt: new Date() } });
  if (isNew || a.type === "message") await reply(`Hi ${user.name.split(/\s+/)[0]}, you're connected to the PSG Hub. Choose which notifications come here: tick **Teams** in My notifications → Settings (${origin()}/notifications?tab=settings).`);
  return 200;
}

/** For Hub Settings: set up or not, who's connected, channels and the latest failures. */
export async function teamsStatus() {
  const since = new Date(Date.now() - 30 * 86400_000);
  const [connected, sent, failed, recent, channels] = await Promise.all([
    prisma.user.count({ where: { teamsConversationId: { not: null }, deactivatedAt: null } }),
    prisma.teamsLog.count({ where: { ok: true, createdAt: { gte: since } } }),
    prisma.teamsLog.count({ where: { ok: false, createdAt: { gte: since } } }),
    prisma.teamsLog.findMany({ where: { ok: false }, orderBy: { createdAt: "desc" }, take: 5, select: { kind: true, error: true, createdAt: true, channelId: true } }),
    prisma.teamsChannel.findMany({ orderBy: { name: "asc" } }),
  ]);
  return { configured: teamsConfigured(), connected, sent30: sent, failed30: failed, recentFailures: recent, channels };
}
