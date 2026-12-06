import { run } from "./lib.mjs";
import { publicUrl, competitorInput, pageText, newLines, newsUrl, parseRss, summaryPrompt, anythingNew, cleanSummary, SUMMARY_SYSTEM, MAX_PAGES } from "../lib/marketingCompetitorCore.ts";

// Marketing stage 3d-1 (6 Dec 2026): competitor watch. No web page or news feed is read here, and
// Claude isn't called: "Check now" is only checked for who may press it, by someone who may not.
export default () => run("marketing-competitors", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Mc${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules ───────────────────────────────────────────────────────────
  ok(publicUrl("https://www.rival.co.uk/news#top") === "https://www.rival.co.uk/news", "a normal https address is fine");
  ok([ "http://rival.co.uk", "https://localhost/x", "https://127.0.0.1/", "https://10.0.0.5/", "https://[::1]/", "https://user:pw@rival.co.uk/", "https://rival.co.uk:8080/", "https://intranet/", "https://box.internal/", "nonsense" ].every(u => publicUrl(u) === null), "the Hub never reads plain http, local or private addresses");
  ok("error" in competitorInput({ name: "X" }) && "error" in competitorInput({ name: "Rival", website: "http://rival.co.uk" }), "a name, and only https websites");
  const ci = competitorInput({ name: " Rival  Ltd ", website: "https://rival.co.uk", pages: "https://rival.co.uk/news https://rival.co.uk/news" });
  ok(ci.name === "Rival Ltd" && ci.pages.length === 1 && ci.newsTerms === '"Rival Ltd"', "pages are de-duplicated and the news search defaults to their name in quotes");
  ok(competitorInput({ name: "Rival", website: "https://rival.co.uk" }).pages[0] === "https://rival.co.uk/", "with no pages, their home page is watched");
  ok("error" in competitorInput({ name: "Rival", pages: Array.from({ length: MAX_PAGES + 1 }, (_, i) => `https://rival.co.uk/p${i}`) }), `up to ${MAX_PAGES} pages`);
  const html = `<html><head><style>.x{}</style><script>var a=1</script></head><body><nav>Home | About</nav><h1>Rival &amp; Co</h1><p>We built the set for <b>Big Show</b> at the Palladium.</p><p>We built the set for <b>Big Show</b> at the Palladium.</p><footer>© 2026</footer></body></html>`;
  const text = pageText(html);
  ok(/Rival & Co/.test(text) && /We built the set for Big Show at the Palladium\./.test(text) && !/var a|Home \| About|© 2026|\.x\{/.test(text) && text.split("\n").length === 2, "a page's words are kept, without scripts, menus, footers or repeats");
  ok(newLines(null, "anything at all here, a long line") .length === 0, "the first look counts as nothing new");
  ok(newLines("Old line that was there before\nShort", "Old line that was there before\nA brand new line about a new contract\nTiny").join() === "A brand new line about a new contract", "after that, new lines (not tiny ones) are what changed");
  ok(/news\.google\.com\/rss\/search\?q=%22Rival%22\+when%3A7d&hl=en-GB&gl=GB/.test(newsUrl('"Rival"')), "news is a Google News search for the last week, in UK English");
  const rss = `<rss><channel><item><title>Rival wins big contract - The Stage</title><link>https://news.google.com/articles/abc</link><pubDate>Mon, 30 Nov 2026 09:00:00 GMT</pubDate><source url="https://thestage.co.uk">The Stage</source></item><item><title>Bad</title><link>javascript:alert(1)</link></item><item><title><![CDATA[Rival &amp; partner open hire depot]]></title><link>https://news.google.com/articles/def</link></item></channel></rss>`;
  const items = parseRss(rss);
  ok(items.length === 2 && items[0].title === "Rival wins big contract" && items[0].source === "The Stage" && items[0].publishedAt?.toISOString().startsWith("2026-11-30") && items[1].title === "Rival & partner open hire depot", "news headlines are read, with their source, and bad links dropped");
  const facts = [{ name: "Rival", changes: [{ url: "https://rival.co.uk/news", lines: ["New depot in Leeds"] }], news: [{ title: "Rival wins contract", source: "The Stage" }] }, { name: "Quiet Co", changes: [], news: [] }];
  const p = summaryPrompt("2026-11-30", facts);
  ok(/## Rival/.test(p) && /New depot in Leeds/.test(p) && /Rival wins contract \(The Stage\)/.test(p) && /## Quiet Co\nNo changes/.test(p), "Claude is given only what changed and the headlines");
  ok(anythingNew(facts) && !anythingNew([{ name: "Q", changes: [{ url: "u", lines: [] }], news: [] }]), "a quiet week needs no Claude call");
  ok(/Use only the facts you are given/.test(SUMMARY_SYSTEM) && /Never add anything from your own knowledge/.test(SUMMARY_SYSTEM), "and is told never to add anything of its own");
  const sum = cleanSummary({ overview: " Busy. ", competitors: [{ name: "Rival", points: ["One", " ", "Two"] }, { name: "Made Up Ltd", points: ["Invented"] }, { name: "Quiet Co", points: [] }] }, ["Rival", "Quiet Co"]);
  ok(sum.overview === "Busy." && sum.competitors.length === 1 && sum.competitors[0].points.join() === "One,Two" && cleanSummary({}, []) === null, "the summary keeps only competitors we watch, and drops empty points");

  // ── Through the Hub ─────────────────────────────────────────────────────
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    const c = await login(client.email);
    ok((await m("/api/marketing/competitors")).status === 403, "people without Marketing can't see competitor watch");
    let r = await send(a, "/api/marketing/competitors", "POST", { name: `${tag} Rival`, website: "https://www.rival-example.co.uk", pages: ["https://www.rival-example.co.uk/news"], notes: "Main rival for hires" });
    const made = await json(r);
    ok(r.status === 201 && made.pages.length === 1 && made.newsTerms === `"${tag} Rival"` && made.active, "a competitor is added");
    ok((await send(a, "/api/marketing/competitors", "POST", { name: `${tag} Rival` })).status === 409, "only once");
    ok((await send(a, "/api/marketing/competitors", "POST", { name: `${tag} Bad`, pages: ["https://192.168.1.1/admin"] })).status === 400, "a private address is refused");
    await db.marketingCompetitorPage.create({ data: { competitorId: made.id, url: "https://www.rival-example.co.uk/news", text: "old words" } });
    await db.marketingCompetitorNews.create({ data: { competitorId: made.id, title: `${tag} headline`, link: "https://news.google.com/articles/x" } });
    await db.marketingCompetitorWeek.upsert({ where: { weekStart: "2001-01-01" }, create: { weekStart: "2001-01-01", summary: JSON.stringify({ overview: `${tag} quiet`, competitors: [] }), facts: "[]", builtAt: new Date() }, update: {} });
    const list = await json(await a("/api/marketing/competitors"));
    const row = list.competitors.find(x => x.id === made.id);
    ok(row?.news.some(n => n.title === `${tag} headline`) && Array.isArray(row.pages) && list.weeks.some(w => w.summary?.overview === `${tag} quiet`), "the page shows competitors, their news and the weekly summaries");
    r = await send(a, `/api/marketing/competitors/${made.id}`, "PUT", { name: `${tag} Rival`, website: "https://www.rival-example.co.uk", pages: ["https://www.rival-example.co.uk/projects"], newsTerms: `"${tag} Rival" theatre` });
    ok(r.status === 200 && (await json(r)).newsTerms === `"${tag} Rival" theatre` && !(await db.marketingCompetitorPage.count({ where: { competitorId: made.id } })), "edited: pages no longer watched are forgotten");
    r = await send(a, `/api/marketing/competitors/${made.id}`, "PUT", { active: false });
    ok(r.status === 200 && (await json(r)).active === false, "watching can be paused");
    ok((await send(c, "/api/marketing/competitors/run", "POST")).status === 403 && (await send(m, "/api/marketing/competitors/run", "POST")).status === 403, "only admins press Check now");
    ok((await send(a, `/api/marketing/competitors/${made.id}`, "DELETE")).status === 200 && !(await db.marketingCompetitorNews.count({ where: { competitorId: made.id } })), "removing one takes its news too");
    ok((await send(a, "/api/marketing/competitors/99999999", "DELETE")).status === 404, "an unknown one is not found");
  } finally {
    await db.marketingCompetitor.deleteMany({ where: { name: { startsWith: tag } } });
    await db.marketingCompetitorWeek.deleteMany({ where: { weekStart: "2001-01-01" } });
  }
});
