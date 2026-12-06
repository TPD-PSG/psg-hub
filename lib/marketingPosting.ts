// Direct posting (Marketing stage 1e, 6 Dec 2026): connecting LinkedIn and Meta (Facebook +
// Instagram) accounts, and sending approved posts when their time comes. Only posts that are
// "scheduled" (which only an approved batch can make) are ever sent. A post whose channel isn't
// connected waits; a failure is tried once more on the next run and then marked failed, which
// shows on the Overview. Everything sent or failed is on the Marketing record.
//
// Setup (Toby, Railway Variables): LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, META_APP_ID,
// META_APP_SECRET. Optional: LINKEDIN_API_VERSION (YYYYMM), META_GRAPH_VERSION (e.g. v23.0).
// See docs/MARKETING_POSTING_SETUP.md.
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { postToGoogle } from "@/lib/marketingGbp";
import {
  MAX_ATTEMPTS, connectionBrand, isDirect, linkedinPost, openToken, pictureToken, postText, sealToken,
  type DirectChannel,
} from "@/lib/marketingPostingCore";

const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
export const callbackUrl = (platform: "linkedin" | "meta") => `${origin()}/api/marketing/connect/callback/${platform}`;

/** LinkedIn wants a dated API version: by default the one from two months ago (always supported). */
function linkedinVersion(now = new Date()) {
  if (process.env.LINKEDIN_API_VERSION) return process.env.LINKEDIN_API_VERSION;
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v23.0"}`;

export function providerReady(platform: string): boolean {
  if (platform === "linkedin") return !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
  if (platform === "facebook" || platform === "instagram") return !!(process.env.META_APP_ID && process.env.META_APP_SECRET);
  return false;
}

// ── Connecting ────────────────────────────────────────────────────────────────────────────────
export function authorizeUrl(platform: DirectChannel, state: string): string {
  if (platform === "linkedin") {
    const q = new URLSearchParams({ response_type: "code", client_id: process.env.LINKEDIN_CLIENT_ID ?? "", redirect_uri: callbackUrl("linkedin"), state, scope: "w_organization_social r_organization_social rw_organization_admin" });
    return `https://www.linkedin.com/oauth/v2/authorization?${q}`;
  }
  const scope = "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management";
  const q = new URLSearchParams({ client_id: process.env.META_APP_ID ?? "", redirect_uri: callbackUrl("meta"), state, scope, response_type: "code" });
  return `https://www.facebook.com/${process.env.META_GRAPH_VERSION ?? "v23.0"}/dialog/oauth?${q}`;
}

export async function json(r: Response) {
  const x = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = x?.error?.message ?? x?.message ?? x?.error_description ?? `${r.status} ${r.statusText}`;
    throw new Error(String(msg).slice(0, 300));
  }
  return x;
}

/**
 * Finish connecting after the person signs in on the platform. Stores the (encrypted) token on
 * the brand's channel. LinkedIn: the company page is the channel's Account ID, or the only page
 * the person administers. Meta: the Facebook Page is the channel's Account ID or the only page;
 * Instagram is the business account linked to that page.
 */
export async function finishConnect(platform: DirectChannel, brandId: number, code: string, userId: number): Promise<string> {
  if (platform === "linkedin") {
    const t = await json(await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl("linkedin"), client_id: process.env.LINKEDIN_CLIENT_ID ?? "", client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? "" }),
    }));
    const ch = await prisma.marketingChannel.findUnique({ where: { brandId_platform: { brandId, platform: "linkedin" } } });
    if (!ch) throw new Error("This brand doesn't have LinkedIn ticked");
    let org = ch.accountId;
    if (!org) {
      const acl = await json(await fetch("https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED", { headers: liHeaders(t.access_token) }));
      const orgs: string[] = (acl.elements ?? []).map((e: { organization?: string }) => e.organization).filter(Boolean);
      if (orgs.length !== 1) throw new Error(orgs.length ? "You administer several LinkedIn pages: put the page's ID in Account ID first" : "Your LinkedIn login doesn't administer a company page");
      org = orgs[0].replace("urn:li:organization:", "");
    }
    await prisma.marketingChannel.update({
      where: { id: ch.id },
      data: {
        accountId: org, tokenEnc: sealToken(t.access_token), refreshEnc: t.refresh_token ? sealToken(t.refresh_token) : null,
        tokenExpiresAt: t.expires_in ? new Date(Date.now() + Number(t.expires_in) * 1000) : null,
        refreshExpiresAt: t.refresh_token_expires_in ? new Date(Date.now() + Number(t.refresh_token_expires_in) * 1000) : null,
        status: "connected", connectedAt: new Date(), connectedById: userId, lastError: null,
        accountName: ch.accountName ?? `LinkedIn page ${org}`,
      },
    });
    return "LinkedIn connected";
  }

  // Meta: user token → long-lived user token → page tokens (which don't expire)
  const short = await json(await fetch(`${graph()}/oauth/access_token?${new URLSearchParams({ client_id: process.env.META_APP_ID ?? "", client_secret: process.env.META_APP_SECRET ?? "", redirect_uri: callbackUrl("meta"), code })}`));
  const long = await json(await fetch(`${graph()}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: process.env.META_APP_ID ?? "", client_secret: process.env.META_APP_SECRET ?? "", fb_exchange_token: short.access_token })}`));
  const pages = await json(await fetch(`${graph()}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,instagram_business_account{id,username}", access_token: long.access_token })}`));
  const list: { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[] = pages.data ?? [];
  const channels = await prisma.marketingChannel.findMany({ where: { brandId, platform: { in: ["facebook", "instagram"] } } });
  const fb = channels.find(c => c.platform === "facebook");
  const wanted = fb?.accountId ?? channels.find(c => c.platform === "instagram")?.accountId ?? null;
  const page = wanted ? list.find(p => p.id === wanted || p.instagram_business_account?.id === wanted) : list.length === 1 ? list[0] : undefined;
  if (!page) throw new Error(list.length ? "You manage several Facebook Pages: put the Page's ID in Account ID first" : "Your Facebook login doesn't manage a Page");
  const done: string[] = [];
  for (const ch of channels) {
    if (ch.platform === "facebook") {
      await prisma.marketingChannel.update({ where: { id: ch.id }, data: { accountId: page.id, accountName: page.name, tokenEnc: sealToken(page.access_token), tokenExpiresAt: null, status: "connected", connectedAt: new Date(), connectedById: userId, lastError: null } });
      done.push("Facebook");
    } else if (page.instagram_business_account) {
      await prisma.marketingChannel.update({ where: { id: ch.id }, data: { accountId: page.instagram_business_account.id, accountName: page.instagram_business_account.username ? `@${page.instagram_business_account.username}` : page.name, tokenEnc: sealToken(page.access_token), tokenExpiresAt: null, status: "connected", connectedAt: new Date(), connectedById: userId, lastError: null } });
      done.push("Instagram");
    }
  }
  if (!done.length) throw new Error("No Facebook or Instagram channel to connect on this brand");
  return `${done.join(" and ")} connected${channels.some(c => c.platform === "instagram") && !done.includes("Instagram") ? " (Instagram isn't linked to that Facebook Page as a business account yet)" : ""}`;
}

export const liHeaders = (token: string) => ({ Authorization: `Bearer ${token}`, "LinkedIn-Version": linkedinVersion(), "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json" });

/** LinkedIn tokens last 60 days; use the refresh token (if LinkedIn gave one) before they run out. */
export async function liveLinkedInToken(ch: { id: number; tokenEnc: string | null; refreshEnc: string | null; tokenExpiresAt: Date | null }): Promise<string> {
  const token = openToken(ch.tokenEnc);
  if (!token) throw new Error("LinkedIn isn't connected");
  if (!ch.tokenExpiresAt || ch.tokenExpiresAt.getTime() - Date.now() > 7 * 86400e3) return token;
  const refresh = openToken(ch.refreshEnc);
  if (!refresh) return token;
  const t = await json(await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: process.env.LINKEDIN_CLIENT_ID ?? "", client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? "" }),
  }));
  await prisma.marketingChannel.update({ where: { id: ch.id }, data: { tokenEnc: sealToken(t.access_token), tokenExpiresAt: t.expires_in ? new Date(Date.now() + Number(t.expires_in) * 1000) : null, ...(t.refresh_token ? { refreshEnc: sealToken(t.refresh_token) } : {}) } });
  return t.access_token;
}

// ── Sending ───────────────────────────────────────────────────────────────────────────────────
type Pic = { id: number; fileMime: string; fileKey: string | null; fileData: string | null };
type Sendable = { id: number; title: string; caption: string | null; link: string | null; channel: string; pics: Pic[] };
type Conn = { id: number; accountId: string | null; tokenEnc: string | null; refreshEnc: string | null; tokenExpiresAt: Date | null };

async function bytesOf(p: Pic): Promise<Buffer> {
  const buf = await loadFile(p.fileKey, p.fileData);
  if (!buf) throw new Error("A picture's file is missing");
  return Buffer.from(buf);
}
const publicPicture = (assetId: number) => `${origin()}/api/marketing/picture/${assetId}?t=${pictureToken(assetId, Date.now() + 3600e3)}`;

async function send(post: Sendable, ch: Conn): Promise<{ externalId: string; url: string | null }> {
  if (!ch.accountId) throw new Error("No account chosen for this channel");
  const text = postText(post);
  const pic = post.pics.find(p => p.fileMime.startsWith("image/")) ?? null;
  if (post.channel === "linkedin") {
    const token = await liveLinkedInToken(ch);
    const author = `urn:li:organization:${ch.accountId}`;
    let image: string | null = null;
    if (pic) {
      const init = await json(await fetch("https://api.linkedin.com/rest/images?action=initializeUpload", { method: "POST", headers: liHeaders(token), body: JSON.stringify({ initializeUploadRequest: { owner: author } }) }));
      const up = await fetch(init.value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(await bytesOf(pic)) });
      if (!up.ok) throw new Error(`LinkedIn picture upload failed (${up.status})`);
      image = init.value.image;
    }
    const r = await fetch("https://api.linkedin.com/rest/posts", { method: "POST", headers: liHeaders(token), body: JSON.stringify(linkedinPost(ch.accountId, text, image)) });
    if (!r.ok) await json(r);
    const id = r.headers.get("x-restli-id") ?? r.headers.get("x-linkedin-id") ?? "";
    return { externalId: id, url: id ? `https://www.linkedin.com/feed/update/${id}/` : null };
  }
  const token = openToken(ch.tokenEnc);
  if (!token) throw new Error("Not connected");
  if (post.channel === "facebook") {
    if (pic) {
      const fd = new FormData();
      fd.append("source", new Blob([new Uint8Array(await bytesOf(pic))], { type: pic.fileMime }), "picture");
      fd.append("caption", text);
      fd.append("access_token", token);
      const x = await json(await fetch(`${graph()}/${ch.accountId}/photos`, { method: "POST", body: fd }));
      return { externalId: String(x.post_id ?? x.id), url: x.post_id ? `https://www.facebook.com/${x.post_id}` : null };
    }
    const x = await json(await fetch(`${graph()}/${ch.accountId}/feed`, { method: "POST", body: new URLSearchParams({ message: text, access_token: token, ...(post.link ? { link: post.link } : {}) }) }));
    return { externalId: String(x.id), url: `https://www.facebook.com/${x.id}` };
  }
  // Instagram: a picture is required; Instagram fetches it from a link that works for an hour
  if (!pic) throw new Error("Instagram posts need a picture");
  const made = await json(await fetch(`${graph()}/${ch.accountId}/media`, { method: "POST", body: new URLSearchParams({ image_url: publicPicture(pic.id), caption: text, access_token: token }) }));
  const pub = await json(await fetch(`${graph()}/${ch.accountId}/media_publish`, { method: "POST", body: new URLSearchParams({ creation_id: made.id, access_token: token }) }));
  return { externalId: String(pub.id), url: null };
}

export type RunResult = { posted: number; failed: number; waiting: number };

/**
 * Send every scheduled post whose time has come. Each post is claimed first, so two runs at once
 * never send it twice. Google posts go to the brand's Business Profile (stage 3b). Posts on channels that can't be sent directly (blog, email) or
 * aren't connected wait, with the reason on the post.
 */
export async function runDuePosts(now = new Date()): Promise<RunResult> {
  const out: RunResult = { posted: 0, failed: 0, waiting: 0 };
  // A claim older than 10 minutes means a run died part-way: let it be tried again
  await prisma.marketingPost.updateMany({ where: { status: "posting", postingSince: { lt: new Date(now.getTime() - 10 * 60e3) } }, data: { status: "scheduled", postingSince: null } });
  const due = await prisma.marketingPost.findMany({
    where: { status: "scheduled", scheduledAt: { lte: now } },
    select: {
      id: true, title: true, caption: true, link: true, channel: true, attempts: true, batchId: true,
      brand: { select: { id: true, name: true, accountsFromId: true } },
      assets: { select: { asset: { select: { id: true, fileMime: true, fileKey: true, fileData: true, rights: true } } } },
    },
    orderBy: { scheduledAt: "asc" }, take: 50,
  });
  for (const p of due) {
    const hold = async (why: string) => { out.waiting++; await prisma.marketingPost.update({ where: { id: p.id }, data: { lastError: why } }); };
    if (!p.brand || !p.channel) { await hold("No brand or channel"); continue; }
    if (p.channel === "blog") { await hold("On Marketing › Website briefs: it's marked posted when its brief is marked live"); continue; }
    if (p.channel !== "google_business" && !isDirect(p.channel)) { await hold("This channel isn't posted from the Hub yet: post it by hand, then mark it posted"); continue; }
    if (p.assets.some(a => a.asset.rights !== "cleared")) { await hold("A picture on it isn't cleared any more"); continue; }
    const pics = p.assets.map(a => a.asset);
    let ch: (Conn & { status: string }) | null = null;
    let sendIt: () => Promise<{ externalId: string; url: string | null }>;
    if (p.channel === "google_business") {
      // Stage 3b: a Google update on the brand's (or its account brand's) Business Profile location
      const loc = (await prisma.marketingBrand.findUnique({ where: { id: connectionBrand(p.brand) }, select: { gbpLocation: true } }))?.gbpLocation;
      if (!loc) { await hold("Waiting for the brand's Google location: choose it on Email, Google & reviews"); continue; }
      if (!(await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { gbpAllowed: true } }))?.gbpAllowed) { await hold("Waiting for Google to be connected with Business Profile access (SEO tab)"); continue; }
      const pic = pics.find(x => x.fileMime.startsWith("image/"));
      sendIt = () => postToGoogle(loc, { text: postText({ title: p.title, caption: p.caption }), link: p.link /* the "Learn more" button */, pictureUrl: pic ? publicPicture(pic.id) : null });
    } else {
      ch = await prisma.marketingChannel.findUnique({ where: { brandId_platform: { brandId: connectionBrand(p.brand), platform: p.channel } }, select: { id: true, status: true, accountId: true, tokenEnc: true, refreshEnc: true, tokenExpiresAt: true } });
      if (!ch || ch.status !== "connected" || !ch.tokenEnc) { await hold("Waiting for this channel to be connected"); continue; }
      if (!providerReady(p.channel)) { await hold("Direct posting isn't set up on the server yet"); continue; }
      const conn = ch, channel = p.channel;
      sendIt = () => send({ id: p.id, title: p.title, caption: p.caption, link: p.link, channel, pics }, conn);
    }
    const claimed = await prisma.marketingPost.updateMany({ where: { id: p.id, status: "scheduled" }, data: { status: "posting", postingSince: now } });
    if (claimed.count !== 1) continue;
    const audit = { postId: p.id, batchId: p.batchId, brandName: p.brand.name, channel: p.channel, title: p.title };
    try {
      const r = await sendIt();
      await prisma.$transaction([
        prisma.marketingPost.update({ where: { id: p.id }, data: { status: "posted", publishedAt: new Date(), externalId: r.externalId || null, postedUrl: r.url, lastError: null, postingSince: null, attempts: { increment: 1 } } }),
        prisma.marketingAudit.create({ data: { ...audit, action: "posted", detail: r.url ?? r.externalId ?? null } }),
      ]);
      out.posted++;
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      const last = p.attempts + 1 >= MAX_ATTEMPTS;
      await prisma.marketingPost.update({ where: { id: p.id }, data: { status: last ? "failed" : "scheduled", lastError: msg, postingSince: null, attempts: { increment: 1 } } });
      if (last) { await prisma.marketingAudit.create({ data: { ...audit, action: "failed", detail: msg } }); out.failed++; }
      else out.waiting++;
      if (ch && /token|expired|OAuth|permission|unauthori[sz]ed|401/i.test(msg)) await prisma.marketingChannel.update({ where: { id: ch.id }, data: { lastError: msg } }).catch(() => {});
    }
  }
  return out;
}

/** Daily: mark connections that have run out, so the brand card says "Needs reconnecting". */
export async function markExpiredChannels(now = new Date()) {
  await prisma.marketingChannel.updateMany({ where: { status: "connected", tokenExpiresAt: { lt: now }, OR: [{ refreshExpiresAt: null }, { refreshExpiresAt: { lt: now } }] }, data: { status: "expired" } });
}
