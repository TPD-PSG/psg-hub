import { run } from "./lib.mjs";
import { settledWeek, cleanTerm, cleanSite, cleanPage, queryBody, readRows, keywordWeek, moved, suggest, pageTotals } from "../lib/marketingSeoCore.ts";

// Marketing stage 2b (6 Dec 2026): Search Console keyword tracking and SEO to-dos. Nothing is fetched
// from Google: locally Google isn't connected, so these check the rules, the refusals and the
// keyword and to-do records.
export default () => run("marketing-seo", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Ms${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  ok(JSON.stringify(settledWeek(new Date("2026-12-06T10:00:00Z"))) === JSON.stringify({ start: "2026-11-23", end: "2026-11-29" }), "on a Sunday, the latest settled week is the one before last");
  ok(settledWeek(new Date("2026-12-10T10:00:00Z")).end === "2026-12-06", "by Thursday last week has settled");
  ok(cleanTerm("  Touring   SET storage ") === "touring set storage" && cleanTerm("x") === null, "keywords are tidied");
  ok(cleanSite("sc-domain:Production-Solutions.group") === "sc-domain:production-solutions.group" && cleanSite("https://x.test") === "https://x.test/" && cleanSite("x.test") === null, "Search Console properties are checked");
  ok(cleanPage("https://x.test/a") === "https://x.test/a" && cleanPage("") === null && cleanPage("x.test") === false, "pages must be full addresses");
  const body = queryBody("2026-11-23", "2026-11-29", ["a", "b"]);
  ok(body.dimensions.join() === "query,page" && body.dimensionFilterGroups[0].filters.length === 2 && body.dataState === "final", "Search Console is asked by keyword and page, settled figures only");
  const rows = readRows({ rows: [{ keys: ["Set Builders", "https://x.test/a"], clicks: 3, impressions: 100, ctr: 0.03, position: 6 }, { keys: ["set builders", "https://x.test/b"], clicks: 1, impressions: 300, ctr: 0.003, position: 14 }] });
  const w = keywordWeek("set builders", rows);
  ok(w.position === 12 && w.clicks === 4 && w.impressions === 400 && w.page === "https://x.test/b", "a keyword's position is weighted by how often each page showed");
  ok(keywordWeek("nothing", rows).position === null, "a keyword nobody saw has no position");
  ok(moved(4.2, 7.5) === "▲ 3.3" && moved(9, 7) === "▼ 2" && moved(5, null) === "new" && moved(null, 5) === "dropped out", "moving up the page counts as up");
  const ideas = suggest({ keywords: [
    { term: "page two", position: 14, impressions: 80, clicks: 1, page: "https://x.test/p", targetPage: null },
    { term: "unseen", position: null, impressions: 0, clicks: 0, page: null, targetPage: "https://x.test/u" },
    { term: "low click", position: 6, impressions: 200, clicks: 1, page: "https://x.test/l", targetPage: null },
    { term: "fine", position: 2, impressions: 200, clicks: 40, page: "https://x.test/f", targetPage: null },
  ], pages: pageTotals([...rows, { query: "q", page: "https://x.test/big", clicks: 1, impressions: 500, ctr: 0, position: 9 }]) });
  const keys = ideas.map(i => i.key);
  ok(keys.includes("page2:page two") && keys.includes("nopage:unseen") && keys.includes("ctr:low click") && keys.includes("lowctr:https://x.test/big") && !keys.some(k => k.includes("fine")), "the figures suggest the right to-dos, and nothing for keywords doing well");
  ok(/x\.test\/u/.test(ideas.find(i => i.key === "nopage:unseen").fix), "a keyword with no page points at the page it should rank with");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const brand = await db.marketingBrand.create({ data: { name: `${tag} Brand` } });
  const g0 = await db.marketingGoogle.findUnique({ where: { id: 1 } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/seo")).status === 403, "staff without Marketing can't see SEO");
    let r = await a("/api/marketing/seo");
    const seo = await json(r);
    ok(r.status === 200 && seo.brands.some(b => b.id === brand.id) && typeof seo.google.connected === "boolean", "the SEO tab lists each brand and whether Google is connected");

    r = await a("/api/marketing/seo/connect");
    if (!process.env.GOOGLE_CLIENT_ID) ok(r.status === 307 && /tab=seo&connect=.*set%20up/i.test(r.headers.get("location") ?? ""), "without the Google app set up, Connect says so instead of failing");
    ok((await m("/api/marketing/seo/connect")).status === 403, "staff can't connect Google");
    r = await a("/api/marketing/connect/callback/google?code=abc&state=forged.sig");
    ok(r.status === 307 && /run%20out|wasn't%20started/i.test(r.headers.get("location") ?? ""), "a Google callback that didn't start here is refused");

    ok((await send(a, "/api/marketing/seo/site", "PUT", { brandId: brand.id, site: "not a site" })).status === 400, "a brand's site must be a Search Console property");
    r = await send(a, "/api/marketing/seo/site", "PUT", { brandId: brand.id, site: "sc-domain:example.test" });
    ok(g0 ? r.status === 400 || r.status === 200 : r.status === 200 && (await db.marketingBrand.findUnique({ where: { id: brand.id } })).searchSite === "sc-domain:example.test", "an admin sets the brand's site");

    r = await send(a, "/api/marketing/seo/keywords", "POST", { brandId: brand.id, term: "  Touring Set Storage ", targetPage: "https://example.test/storage" });
    const k = await json(r);
    ok(r.status === 201 && k.term === "touring set storage", "a keyword can be tracked");
    ok((await send(a, "/api/marketing/seo/keywords", "POST", { brandId: brand.id, term: "touring set storage" })).status === 409, "but only once");
    ok((await send(a, "/api/marketing/seo/keywords", "POST", { brandId: brand.id, term: "x" })).status === 400 && (await send(a, "/api/marketing/seo/keywords", "POST", { brandId: brand.id, term: "ok term", targetPage: "nope" })).status === 400, "short keywords and bad pages are refused");
    ok((await send(a, `/api/marketing/seo/keywords/${k.id}`, "PUT", { targetPage: "https://example.test/new" })).status === 200, "its page can be changed");

    await db.marketingKeywordWeek.createMany({ data: [{ keywordId: k.id, week: "2026-11-16", position: 9.5, clicks: 2, impressions: 40, page: "https://example.test/storage" }, { keywordId: k.id, week: "2026-11-23", position: 7, clicks: 5, impressions: 60, page: "https://example.test/storage" }] });
    const again = await json(await a("/api/marketing/seo"));
    const kk = again.brands.find(b => b.id === brand.id).keywords[0];
    ok(kk.weeks[0].week === "2026-11-23" && kk.weeks[0].position === 7 && kk.weeks[1].position === 9.5, "its weeks show newest first");
    const ov = await json(await a("/api/marketing/overview"));
    ok(ov.tiles && "position" in ov.tiles, "the Overview has an average Google position");

    r = await send(a, "/api/marketing/seo/tasks", "POST", { brandId: brand.id, issue: "Add the Lyric case study", page: "https://example.test/work" });
    const t = await json(r);
    ok(r.status === 201 && t.source === "manual", "a to-do can be added by hand");
    ok((await send(a, "/api/marketing/seo/tasks", "POST", { brandId: brand.id, issue: " " })).status === 400, "a to-do needs saying what's wrong");
    ok((await send(a, `/api/marketing/seo/tasks/${t.id}`, "PUT", { status: "done" })).status === 200 && !(await json(await a("/api/marketing/seo"))).brands.find(b => b.id === brand.id).seoTasks.some(x => x.id === t.id), "a done to-do leaves the list");
    await db.marketingSeoTask.create({ data: { brandId: brand.id, key: "page2:x", issue: "auto", source: "auto" } });
    let dup = 0;
    try { await db.marketingSeoTask.create({ data: { brandId: brand.id, key: "page2:x", issue: "auto again", source: "auto" } }); } catch { dup = 1; }
    ok(dup === 1, "a suggestion is only ever made once per brand");

    ok((await send(m, "/api/marketing/seo/run", "POST")).status === 403, "staff can't run the Search Console read");
    if (!g0) ok((await send(a, "/api/marketing/seo/run", "POST")).status === 400, "without Google connected, Update now says so");
    ok((await send(a, `/api/marketing/seo/keywords/${k.id}`, "DELETE")).status === 200 && (await db.marketingKeywordWeek.count({ where: { keywordId: k.id } })) === 0, "removing a keyword removes its weeks");
  } finally {
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
  }
});
