import { run } from "./lib.mjs";
import { contentTypeOf, mixOf, groupBy, readFigures, rate, linkedinFigures, facebookFigures, instagramFigures } from "../lib/marketingResultsCore.ts";

// Marketing content mix and results by post (14 Dec 2026)
export default () => run("marketing-results", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  ok(contentTypeOf({ contentType: "crew", productionId: 3 }) === "crew", "a type set by hand wins");
  ok(contentTypeOf({ sourceType: "new_team" }) === "crew" && contentTypeOf({ sourceType: "tws_build" }) === "behind_scenes" && contentTypeOf({ productionId: 4 }) === "shows" && contentTypeOf({}) === "brand", "otherwise it's worked out from where it came from");
  ok(contentTypeOf({ tags: "BTS, workshop", productionId: 4 }) === "behind_scenes", "tags count before the show");
  const lop = mixOf([..."aaaaa"].map(() => ({ type: "shows", posted: true })));
  ok(lop.warnings.some(w => w.includes("Shows is 100%")) && lop.warnings.some(w => w.includes("Nothing about crew")), "a lopsided mix is flagged");
  ok(mixOf([{ type: "shows", posted: true }]).warnings.length === 0, "but not with too few posts to tell");
  const g = groupBy([{ id: 1, channel: "linkedin", reach: 100, engagement: 10, clicks: 2, hasFigures: true }, { id: 2, channel: "linkedin", reach: 0, engagement: 0, clicks: 0, hasFigures: false }], p => p.channel, k => k);
  ok(g[0].posts === 2 && g[0].withFigures === 1 && g[0].rate === 10, "groups add up, counting posts without figures");
  ok(rate(5, 0) === null && "error" in readFigures({ reach: -1 }) && readFigures({ reach: "12.4", engagement: "", clicks: 3 }).reach === 12, "figures are whole numbers, 0 or more");
  ok(linkedinFigures({ elements: [{ totalShareStatistics: { uniqueImpressionsCount: 50, likeCount: 2, commentCount: 1, shareCount: 1, clickCount: 4 } }] }).engagement === 4, "LinkedIn's answer is read");
  ok(facebookFigures({ data: [{ name: "post_impressions_unique", values: [{ value: 80 }] }, { name: "post_clicks", values: [{ value: 6 }] }] }, { reactions: { summary: { total_count: 3 } }, comments: { summary: { total_count: 2 } }, shares: { count: 1 } }).engagement === 6, "and Facebook's");
  ok(instagramFigures({ data: [{ name: "reach", total_value: { value: 40 } }, { name: "total_interactions", total_value: { value: 9 } }] }).reach === 40, "and Instagram's");

  const tag = Date.now().toString(36).slice(-5);
  const made = { posts: [] };
  try {
    made.prod = await db.production.create({ data: { name: `ZZ Mix show ${tag}`, type: "play", status: "running" } });
    const ago = d => new Date(Date.now() - d * 86400e3);
    const mk = data => db.marketingPost.create({ data: { title: `ZZ ${tag} ${data.title}`, channel: "linkedin", status: "posted", publishedAt: ago(2), ...data, title: `ZZ ${tag} ${data.title}` } });
    made.posts.push(await mk({ title: "Show post", productionId: made.prod.id }));
    made.posts.push(await mk({ title: "Crew post", sourceType: "new_team", channel: "facebook" }));
    made.posts.push(await mk({ title: "Planned", status: "scheduled", publishedAt: null, scheduledAt: new Date(Date.now() + 3 * 86400e3) }));
    await db.marketingPostStat.create({ data: { postId: made.posts[0].id, reach: 200, engagement: 20, clicks: 5, pulledAt: new Date() } });
    const a = await login(admin.email);
    const ym = new Date().toISOString().slice(0, 7);
    const get = async () => (await a(`/api/marketing/results?from=${ym}&to=${ym}`)).json();
    let d = await get();
    const mine = d.posts.filter(p => p.title.includes(tag));
    ok(mine.length === 2 && d.planned.some(p => p.title.includes(tag)), "posted posts are in results, planned ones only in the mix");
    const show = mine.find(p => p.title.endsWith("Show post"));
    ok(show.type === "shows" && show.reach === 200 && show.rate === 10 && show.hasFigures, "a post's figures and type show");
    ok(d.byShow.some(g => g.label === made.prod.name && g.reach >= 200) && d.byPlatform.some(g => g.label === "Facebook"), "results are totted up by show and platform");
    const crew = mine.find(p => p.title.endsWith("Crew post"));
    const post = b => a("/api/marketing/results", { method: "POST", body: JSON.stringify(b) });
    let r = await post({ postId: crew.id, contentType: "behind_scenes", reach: 90, engagement: 9, clicks: 1 });
    d = await get();
    const crew2 = d.posts.find(p => p.id === crew.id);
    ok(r.ok && crew2.type === "behind_scenes" && crew2.typeSet && crew2.reach === 90 && crew2.byHand, "the type and figures can be set by hand");
    ok((await post({ postId: crew.id, contentType: "nonsense" })).status === 400, "only the four types");
    ok((await post({ postId: made.posts[2].id, reach: 5 })).status === 400, "figures wait until it's posted");
    ok((await a("/api/marketing/results?from=2026-12&to=2026-01")).status === 400, "months the wrong way round are refused");
    const f = await login(freelancer.email);
    ok((await f(`/api/marketing/results?from=${ym}&to=${ym}`)).status >= 400, "freelancers can't see marketing results");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const p of made.posts) await db.marketingPost.delete({ where: { id: p.id } }).catch(() => {});
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
  }
});
