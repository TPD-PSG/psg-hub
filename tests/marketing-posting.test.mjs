import { run } from "./lib.mjs";
import { readFileSync } from "node:fs";
import { sealToken, openToken, signState, readState, pictureToken, pictureTokenOk, linkedinPost, escapeLinkedIn, postText, connectionBrand, isDirect, daysLeft } from "../lib/marketingPostingCore.ts";

// Marketing module stage 1e (6 Dec 2026): direct posting. Nothing is sent anywhere: locally no
// channel is connected and the developer apps aren't set up, so these check the rules, the refusals
// and that posts wait rather than go.
export default () => run("marketing-posting", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Mq${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  // The server's AUTH_SECRET (from the environment on GitHub, else .env locally; never printed), to sign
  // picture links like the server does
  let secret = process.env.AUTH_SECRET ?? "";
  if (!secret) { try { secret = (readFileSync(new URL("../.env", import.meta.url), "utf8").match(/^AUTH_SECRET=["']?([^"'\n]+)/m) ?? [])[1] ?? ""; } catch { /* no .env */ } }

  // ── The rules (no server) ───────────────────────────────────────────────
  const s = "x".repeat(40);
  const sealed = sealToken("abc-token", s);
  ok(!sealed.includes("abc-token") && openToken(sealed, s) === "abc-token", "tokens are stored encrypted and read back");
  ok(openToken(sealed, "y".repeat(40)) === null && openToken(sealed.slice(0, -3) + "AAA", s) === null, "a wrong key or tampered token reads as nothing");
  const st = signState({ brandId: 3, platform: "linkedin", userId: 7, at: Date.now() }, s);
  ok(readState(st, Date.now(), s)?.brandId === 3, "the sign-in round trip carries the brand");
  ok(readState(st, Date.now() + 16 * 60e3, s) === null && readState(st.replace(/.$/, c => (c === "A" ? "B" : "A")), Date.now(), s) === null, "it runs out after 15 minutes and can't be forged");
  const pt = pictureToken(5, Date.now() + 3600e3, s);
  ok(pictureTokenOk(5, pt, Date.now(), s) && !pictureTokenOk(6, pt, Date.now(), s) && !pictureTokenOk(5, pt, Date.now() + 2 * 3600e3, s), "picture links work for one picture, for an hour");
  const li = linkedinPost("105539420", "Hello (world) #tag", "urn:li:image:1");
  ok(li.author === "urn:li:organization:105539420" && li.commentary === "Hello \\(world\\) \\#tag" && li.content.media.id === "urn:li:image:1" && li.lifecycleState === "PUBLISHED", "LinkedIn gets a company page post with its text escaped");
  ok(escapeLinkedIn("a_b*c") === "a\\_b\\*c", "LinkedIn markup characters are escaped");
  ok(postText({ caption: "Hi", title: "T", link: "https://x.test" }) === "Hi\n\nhttps://x.test" && postText({ caption: "See https://x.test", title: "T", link: "https://x.test" }) === "See https://x.test", "the link is added once");
  ok(connectionBrand({ id: 3, accountsFromId: 1 }) === 1 && connectionBrand({ id: 1, accountsFromId: null }) === 1, "a division posts through its parent's connection");
  ok(isDirect("instagram") && !isDirect("blog") && daysLeft(new Date(Date.now() + 3 * 86400e3 + 60e3)) === 3, "only LinkedIn, Facebook and Instagram are sent directly");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  try {
    const a = await login(admin.email);
    const brand = await db.marketingBrand.create({ data: { name: `${tag} Parent`, channels: { create: [{ platform: "linkedin" }, { platform: "blog" }, { platform: "facebook" }] } } });
    const div = await db.marketingBrand.create({ data: { name: `${tag} Division`, accountsFromId: brand.id, channels: { create: [{ platform: "linkedin" }] } } });

    // Connecting
    let r = await a(`/api/marketing/connect/linkedin?brandId=${brand.id}`);
    ok(r.status === 307 && /tab=brands&connect=.*set%20up/i.test(r.headers.get("location") ?? ""), "without the developer app set up, Connect says so instead of failing");
    ok((await a(`/api/marketing/connect/linkedin?brandId=${div.id}`)).status === 400, "a division is connected on its parent");
    ok((await a(`/api/marketing/connect/instagram?brandId=${brand.id}`)).status === 400, "only channels the brand has");
    ok((await a(`/api/marketing/connect/blog?brandId=${brand.id}`)).status === 400, "only LinkedIn, Facebook and Instagram connect");
    r = await a(`/api/marketing/connect/callback/linkedin?code=abc&state=forged.sig`);
    ok(r.status === 307 && /run%20out|wasn't%20started/i.test(r.headers.get("location") ?? ""), "a callback that didn't start here is refused");
    ok((await send(a, `/api/marketing/brands/${brand.id}/channels`, "PUT", { platform: "linkedin", accountId: "bad id!" })).status === 400, "an account ID must look like one");
    ok((await send(a, `/api/marketing/brands/${brand.id}/channels`, "PUT", { platform: "linkedin", accountId: "105539420" })).status === 200 && (await db.marketingChannel.findFirst({ where: { brandId: brand.id, platform: "linkedin" } })).accountId === "105539420", "the page to post to can be set");

    // Posts wait until connected
    const past = new Date(Date.now() - 60e3);
    const p1 = await db.marketingPost.create({ data: { title: `${tag} li`, caption: "x", status: "scheduled", channel: "linkedin", brandId: div.id, scheduledAt: past } });
    const p2 = await db.marketingPost.create({ data: { title: `${tag} blog`, caption: "x", status: "scheduled", channel: "blog", brandId: brand.id, scheduledAt: past } });
    const p3 = await db.marketingPost.create({ data: { title: `${tag} later`, caption: "x", status: "scheduled", channel: "facebook", brandId: brand.id, scheduledAt: new Date(Date.now() + 86400e3) } });
    const p4 = await db.marketingPost.create({ data: { title: `${tag} draft`, caption: "x", status: "draft", channel: "facebook", brandId: brand.id, scheduledAt: past } });
    const m0 = await login(member.email);
    ok((await send(m0, "/api/marketing/run", "POST")).status === 403, "staff without Marketing can't run posting");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "marketing"] }) } });
    ok((await send(await login(member.email), "/api/marketing/run", "POST")).status === 403, "only admins press Post due now");
    r = await send(a, "/api/marketing/run", "POST");
    const after = Object.fromEntries((await db.marketingPost.findMany({ where: { id: { in: [p1.id, p2.id, p3.id, p4.id] } } })).map(p => [p.id, p]));
    ok(r.status === 200 && after[p1.id].status === "scheduled" && /connected/.test(after[p1.id].lastError ?? ""), "a post on a channel that isn't connected waits, saying why");
    ok(after[p2.id].status === "scheduled" && /Website briefs/.test(after[p2.id].lastError ?? ""), "blog posts wait for their website brief to go live");
    ok(!after[p3.id].lastError && !after[p4.id].lastError && after[p4.id].status === "draft", "posts not due yet, and drafts, are left alone");
    ok((await db.marketingAudit.count({ where: { postId: { in: [p1.id, p2.id] } } })) === 0, "nothing is recorded as posted");

    // Failed posts show on the Overview; fixing one sends it back for approval with a fresh try
    const p5 = await db.marketingPost.create({ data: { title: `${tag} failed`, caption: "x", status: "failed", channel: "facebook", brandId: brand.id, scheduledAt: past, attempts: 2, lastError: "Page token rejected" } });
    const ov = await json(await a("/api/marketing/overview"));
    ok((ov.problems ?? []).some(x => x.id === p5.id && x.lastError === "Page token rejected") && (ov.problems ?? []).some(x => x.id === p1.id), "the Overview lists failed and waiting posts with the reason");
    r = await send(a, `/api/marketing/${p5.id}`, "PUT", { caption: "fixed" });
    const p5b = await db.marketingPost.findUnique({ where: { id: p5.id } });
    ok(r.status === 200 && p5b.status === "in_batch" && p5b.attempts === 0 && !p5b.lastError, "fixing a failed post sends it back to be approved, with a fresh try");
    await db.marketingPost.update({ where: { id: p5.id }, data: { status: "posting" } });
    ok((await send(a, `/api/marketing/${p5.id}`, "PUT", { caption: "again" })).status === 409, "a post can't be changed while it's being sent");
    ok((await m0(`/api/marketing/connect/linkedin?brandId=${brand.id}`)).status === 403, "staff can't connect accounts");

    // Picture links for Instagram
    const pic = await db.marketingAsset.create({ data: { title: `${tag} pic`, brandId: brand.id, rights: "cleared", fileName: "p.png", fileMime: "image/png", fileSize: 1, fileData: "iVBORw0KGgo=" } });
    const held = await db.marketingAsset.create({ data: { title: `${tag} held`, brandId: brand.id, rights: "awaiting_client", fileName: "h.png", fileMime: "image/png", fileSize: 1, fileData: "iVBORw0KGgo=" } });
    if (secret) {
      ok((await anon(`/api/marketing/picture/${pic.id}?t=${pictureToken(pic.id, Date.now() + 3600e3, secret)}`)).status === 200, "a signed picture link opens without signing in");
      ok((await anon(`/api/marketing/picture/${held.id}?t=${pictureToken(held.id, Date.now() + 3600e3, secret)}`)).status === 404, "but never for a picture that isn't cleared");
    }
    ok((await anon(`/api/marketing/picture/${pic.id}?t=123.abc`)).status === 404 && (await anon(`/api/marketing/picture/${pic.id}`)).status === 404, "without a good signature it's not found");
  } finally {
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingAsset.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: `${tag} Division` } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
  }
});
