import { run } from "./lib.mjs";
import { cleanWebsite, siteFromSearch, briefFromPost, briefFromSeo, briefText } from "../lib/marketingWebBriefCore.ts";

// Marketing stage 2c (6 Dec 2026): website briefs for Claude Code. Approving a blog post makes its
// brief; an approver turns an SEO to-do into one; anyone in Marketing can type one in. Marking it
// live marks the post posted (or the to-do done). Nothing here talks to a website.
export default () => run("marketing-web-briefs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Mw${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const week = "2099-03-02";

  // ── The rules ───────────────────────────────────────────────────────────
  ok(cleanWebsite("Production-Solutions.group/about") === "https://production-solutions.group/" && cleanWebsite("") === null && cleanWebsite("nope") === false, "website addresses are tidied to the site itself");
  ok(siteFromSearch("sc-domain:example.test") === "https://example.test/" && siteFromSearch("https://x.test/") === "https://x.test/" && siteFromSearch(null) === null, "the website falls back to the Search Console site");
  const fromPost = briefFromPost({ title: "The Lyric build", caption: "We built it.", link: "https://example.test/lyric", sourceLabel: "TWS build" });
  ok(fromPost.kind === "blog" && /We built it/.test(fromPost.details) && /example\.test\/lyric/.test(fromPost.details), "a post's brief carries its text and link");
  const fromSeo = briefFromSeo({ issue: "Page 2 for set storage", fix: "Add a section", page: "https://example.test/storage", keyword: "set storage" });
  ok(fromSeo.kind === "seo_fix" && fromSeo.page === "https://example.test/storage" && /Add a section/.test(fromSeo.details), "an SEO to-do's brief carries the problem, keyword and fix");
  const text = briefText({ id: 7, ...fromPost, brand: { name: "PSG", website: "https://example.test/", voice: "Plain and warm.", guidance: null }, pictures: [{ name: "Set", url: "https://hub.test/p", credit: "Design: J Smith" }], hubUrl: "https://hub.test/marketing?tab=website" });
  ok(/^# Website brief: The Lyric build/.test(text) && /Brief: #7|brief: #7/i.test(text) && /Design: J Smith/.test(text) && /Plain and warm/.test(text) && /pull request/.test(text) && /sitemap/.test(text), "the Claude Code text has the task, pictures with credits, the brand's voice and the checks");
  ok(!/sitemap/.test(briefText({ id: 8, ...fromSeo, brand: { name: "PSG", website: null, voice: null, guidance: null }, pictures: [], hubUrl: "x" })) , "an SEO fix doesn't ask for a new post's checks");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, searchSite: "sc-domain:example.test", voice: "Friendly", channels: { create: [{ platform: "blog" }] } } });
  const theirs = await db.marketingBrand.create({ data: { name: `${tag} Theirs`, approvers: { create: [{ userId: member.id }] } } });
  const batch = await db.marketingBatch.create({ data: { weekStart: week } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/web-briefs")).status === 403, "staff without Marketing can't see website briefs");

    // Approving a blog post makes its brief, once
    const pic = await db.marketingAsset.create({ data: { title: `${tag} pic`, brandId: ours.id, rights: "cleared", needsCredit: true, creditLine: "Design: J Smith", fileName: "p.png", fileMime: "image/png", fileSize: 1, fileData: "AA==" } });
    const mk = (title, channel) => db.marketingPost.create({ data: { title: `${tag} ${title}`, caption: "The story of the build.", status: "in_batch", channel, brandId: ours.id, batchId: batch.id, byBot: true, scheduledAt: new Date("2099-03-03T09:00:00Z"), assets: { create: channel === "blog" ? [{ assetId: pic.id }] : [] } } });
    const blog = await mk("blog", "blog");
    const li = await mk("linkedin", "linkedin");
    let r = await send(a, `/api/marketing/batches/${batch.id}/approve`, "POST", { approve: [blog.id, li.id] });
    const out = await json(r);
    ok(r.status === 200 && out.briefs === 1, "approving a batch makes a brief for the blog post only");
    let list = await json(await a("/api/marketing/web-briefs"));
    const wb = list.open?.find(b => b.sourceType === "post" && b.title === `${tag} blog`);
    ok(!!wb && /The story of the build/.test(wb.text) && /api\/marketing\/assets\/\d+\/file/.test(wb.text) && /Design: J Smith/.test(wb.text) && /https:\/\/example\.test\//.test(wb.text) && /Friendly/.test(wb.text), "its brief has the post's words, cleared pictures with credits, the website and the brand's voice");

    // Copied, then live: the post is marked posted
    ok((await send(a, `/api/marketing/web-briefs/${wb.id}`, "PUT", { copied: true })).status === 200 && (await db.marketingWebBrief.findUnique({ where: { id: wb.id } })).status === "copied", "copying is noted");
    ok((await send(a, `/api/marketing/web-briefs/${wb.id}`, "PUT", { status: "live", liveUrl: "not a url" })).status === 400, "going live needs its web address");
    r = await send(a, `/api/marketing/web-briefs/${wb.id}`, "PUT", { status: "live", liveUrl: "https://example.test/blog/lyric" });
    const post = await db.marketingPost.findUnique({ where: { id: blog.id } });
    ok(r.status === 200 && post.status === "posted" && post.postedUrl === "https://example.test/blog/lyric", "marking it live marks the blog post posted at that address");
    ok((await db.marketingAudit.count({ where: { postId: blog.id, action: "posted" } })) === 1, "and it's on the record");
    list = await json(await a("/api/marketing/web-briefs"));
    ok(!list.open.some(b => b.id === wb.id) && list.done.some(b => b.id === wb.id && b.liveUrl), "a live brief moves to Done lately");

    // SEO to-dos: only the brand's approvers send them, once; live ticks the to-do off
    const t1 = await db.marketingSeoTask.create({ data: { brandId: ours.id, issue: `${tag} page two`, fix: "Add a section", keyword: "set storage", page: "https://example.test/storage" } });
    const t2 = await db.marketingSeoTask.create({ data: { brandId: theirs.id, issue: `${tag} theirs` } });
    ok((await send(a, "/api/marketing/web-briefs", "POST", { seoTaskId: t2.id })).status === 403, "an admin can't approve an SEO fix for a brand with named approvers");
    r = await send(a, "/api/marketing/web-briefs", "POST", { seoTaskId: t1.id });
    const sb = await json(r);
    ok(r.status === 201 && sb.kind === "seo_fix", "an approver sends an SEO to-do to the website");
    ok((await send(a, "/api/marketing/web-briefs", "POST", { seoTaskId: t1.id })).status === 409, "but only once");
    const seo = await json(await a("/api/marketing/seo"));
    ok(seo.brands.find(b => b.id === ours.id).seoTasks.find(t => t.id === t1.id)?.briefed === true, "the SEO tab shows it's on the briefs list");
    await send(a, `/api/marketing/web-briefs/${sb.id}`, "PUT", { status: "live", liveUrl: "https://example.test/storage" });
    ok((await db.marketingSeoTask.findUnique({ where: { id: t1.id } })).status === "done", "and the to-do is done once the fix is live");

    // Typed in, dismissed, brought back
    ok((await send(a, "/api/marketing/web-briefs", "POST", { brandId: ours.id, kind: "page", title: " " , details: "x" })).status === 400, "a brief needs a title and what's needed");
    ok((await send(a, "/api/marketing/web-briefs", "POST", { brandId: ours.id, kind: "poster", title: "t", details: "x" })).status === 400, "and a known kind");
    r = await send(a, "/api/marketing/web-briefs", "POST", { brandId: ours.id, kind: "page", title: `${tag} new team page`, details: "Add Sam to the team page", page: "https://example.test/team" });
    const hand = await json(r);
    ok(r.status === 201 && hand.sourceType === null, "a brief can be typed in");
    ok((await send(a, `/api/marketing/web-briefs/${hand.id}`, "PUT", { status: "dismissed" })).status === 200 && (await send(a, `/api/marketing/web-briefs/${hand.id}`, "PUT", { status: "ready" })).status === 200 && (await db.marketingWebBrief.findUnique({ where: { id: hand.id } })).status === "ready", "a dropped brief can be brought back");

    // Brand website: admins only
    ok((await send(a, "/api/marketing/web-briefs/website", "PUT", { brandId: ours.id, website: "bad" })).status === 400, "a brand's website must be an address");
    ok((await send(a, "/api/marketing/web-briefs/website", "PUT", { brandId: ours.id, website: "www.example.test" })).status === 200 && (await db.marketingBrand.findUnique({ where: { id: ours.id } })).website === "https://www.example.test/", "an admin sets the brand's website");
  } finally {
    await db.marketingAudit.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingAsset.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingBatch.deleteMany({ where: { weekStart: week } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
  }
});
