// Microsoft Teams, the parts that don't touch the network (2 Dec 2026), so the tests can load them:
// which webhook and service links are allowed, the message card, checking a message really came from
// Microsoft's Bot Framework, and the Teams app package (a zip of a manifest and two icons).
import crypto from "crypto";

const hostOf = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password && (!x.port || x.port === "443") ? x.hostname.toLowerCase() : null; } catch { return null; } };

/** A Teams Workflows (or older connector) webhook link: https on Microsoft's own hosts only. */
export function isWebhookUrl(u: string) {
  const h = hostOf(u);
  return !!h && [".logic.azure.com", ".api.powerplatform.com", ".webhook.office.com"].some(s => h.endsWith(s));
}

/** Where the Bot Framework says to reply. The bot's token is sent there, so only Microsoft's hosts. */
export function isServiceUrl(u: string) {
  const h = hostOf(u);
  return !!h && (h === "smba.trafficmanager.net" || h.endsWith(".botframework.com") || h.endsWith(".trafficmanager.net") && h.startsWith("smba"));
}

/** Shown instead of a webhook link (it's a secret: anyone with it can post). */
export const maskWebhook = (u: string) => `${hostOf(u) ?? "link"} …${u.slice(-6)}`;

// Card text shows markdown: text from outside (show report notes, names) mustn't become a link (round 4 audit)
const plain = (t: string) => t.replace(/\]\s*\(/g, "] (").replace(/<(https?:)/gi, "‹$1");
const absolute = (link: string | null | undefined, origin: string) => (link ? (link.startsWith("http") ? link : `${origin}${link}`) : origin);

/** The card the Hub sends to Teams: heading, details, and a button to open it in the Hub. */
export function hubCard(n: { title: string; body?: string | null; link?: string | null }, origin: string) {
  return {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4",
    body: [
      { type: "TextBlock", text: "PSG Hub", size: "Small", isSubtle: true, spacing: "None" },
      { type: "TextBlock", text: plain(n.title.slice(0, 200)), weight: "Bolder", size: "Medium", wrap: true },
      ...(n.body ? [{ type: "TextBlock", text: plain(n.body.replace(/[ \t\r]+/g, " ").replace(/ *\n[\s]*/g, "\n\n").trim().slice(0, 1000)), wrap: true }] : []),
    ],
    actions: [{ type: "Action.OpenUrl", title: "Open in the PSG Hub", url: absolute(n.link, origin) }],
  };
}
const attach = (card: object) => [{ contentType: "application/vnd.microsoft.card.adaptive", contentUrl: null, content: card }];
/** For a channel's Workflows webhook ("Post to a channel when a webhook request is received"). */
export const channelPayload = (card: object) => ({ type: "message", attachments: attach(card) });
/** For a message from the bot to one person. */
export const botMessage = (card: object, summary: string) => ({ type: "message", summary: summary.slice(0, 100), attachments: attach(card) });

// ── Checking a request came from the Bot Framework ────────────────────────────────────────────
export type Jwk = { kid: string; kty: string; n: string; e: string; endorsements?: string[] };
const b64json = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

/** Is this the Bot Framework's signed token for our bot? (RS256, issuer, audience, time, service URL) */
export function verifyBotToken(authHeader: string | null, o: { keys: Jwk[]; appId: string; serviceUrl?: string; now?: number }): { ok: true } | { ok: false; reason: string } {
  const m = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(authHeader ?? "");
  if (!m) return { ok: false, reason: "no token" };
  let head: { alg?: string; kid?: string }, claims: { iss?: string; aud?: string; exp?: number; nbf?: number; serviceurl?: string; serviceUrl?: string };
  try { head = b64json(m[1]); claims = b64json(m[2]); } catch { return { ok: false, reason: "unreadable token" }; }
  if (head.alg !== "RS256") return { ok: false, reason: "wrong algorithm" };
  const key = o.keys.find(k => k.kid === head.kid);
  if (!key) return { ok: false, reason: "unknown key" };
  if (key.endorsements && !key.endorsements.includes("msteams")) return { ok: false, reason: "key not for Teams" };
  let good = false;
  try { good = crypto.verify("RSA-SHA256", Buffer.from(`${m[1]}.${m[2]}`), crypto.createPublicKey({ key: { kty: key.kty, n: key.n, e: key.e }, format: "jwk" }), Buffer.from(m[3], "base64url")); } catch { good = false; }
  if (!good) return { ok: false, reason: "bad signature" };
  const now = Math.floor((o.now ?? Date.now()) / 1000), skew = 300;
  if (claims.iss !== "https://api.botframework.com") return { ok: false, reason: "wrong issuer" };
  if (claims.aud !== o.appId) return { ok: false, reason: "wrong audience" };
  if (!claims.exp || claims.exp + skew < now) return { ok: false, reason: "expired" };
  if (claims.nbf && claims.nbf - skew > now) return { ok: false, reason: "not yet valid" };
  const su = claims.serviceurl ?? claims.serviceUrl;
  if (o.serviceUrl && su && su.replace(/\/$/, "") !== o.serviceUrl.replace(/\/$/, "")) return { ok: false, reason: "service URL doesn't match" };
  return { ok: true };
}

// ── The Teams app package ─────────────────────────────────────────────────────────────────────
export function teamsManifest(o: { botId: string; hubUrl: string; version?: string }) {
  const host = new URL(o.hubUrl).hostname;
  return {
    $schema: "https://developer.microsoft.com/en-us/json-schemas/teams/v1.17/MicrosoftTeams.schema.json",
    manifestVersion: "1.17", version: o.version ?? "1.0.0", id: o.botId,
    developer: { name: "Production Solutions Group", websiteUrl: o.hubUrl, privacyUrl: `${o.hubUrl}/terms`, termsOfUseUrl: `${o.hubUrl}/terms` },
    name: { short: "PSG Hub", full: "PSG Hub notifications" },
    description: { short: "Your PSG Hub notifications in Teams", full: "Sends you the PSG Hub notifications you've chosen in My notifications → Settings, with a button to open each one in the Hub." },
    icons: { color: "color.png", outline: "outline.png" }, accentColor: "#0B1B3F",
    bots: [{ botId: o.botId, scopes: ["personal"], supportsFiles: false, isNotificationOnly: false }],
    permissions: ["identity", "messageTeamMembers"], validDomains: [host],
  };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A plain (stored, uncompressed) zip, enough for a Teams app package. */
export function zip(files: { name: string; data: Buffer }[]) {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8"), crc = crc32(f.data), size = f.data.length;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(size, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0, 8); cen.writeUInt16LE(0, 10); cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x21, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(size, 20); cen.writeUInt32LE(size, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
    parts.push(local, name, f.data); central.push(cen, name);
    offset += 30 + name.length + size;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}
