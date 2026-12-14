import { run } from "./lib.mjs";
import { dealFacts, dealPostDraft } from "../lib/dealPostCore.ts";

// A suggested post when a BD deal is won (14 Dec 2026)
export default () => run("deal-post", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const w = { id: 1, title: "ZZ Big Musical", type: "production", clientName: "ZZ Producers", companyName: "Production Solutions Group", reason: "Best tour plan" };
  ok(dealFacts(w) === 'Production Solutions Group won the production management work "ZZ Big Musical" for ZZ Producers. Why we won: Best tour plan', "the bot gets the win's facts");
  const d = dealPostDraft(w);
  ok(d.title === "Win: ZZ Big Musical" && d.caption.includes("with ZZ Producers") && d.notes.includes("Check ZZ Producers"), "the draft names the client and reminds Marketing to check");

  const tag = Date.now().toString(36).slice(-5);
  let opp, open;
  try {
    opp = await db.opportunity.create({ data: { title: `ZZ Won Deal ${tag}`, type: "event", stage: "won", stageChangedAt: new Date() } });
    open = await db.opportunity.create({ data: { title: `ZZ Open Deal ${tag}`, type: "event", stage: "proposal" } });
    const a = await login(admin.email), f = await login(freelancer.email);
    let r = await a(`/api/opportunities/${opp.id}/suggest-post`, { method: "POST" });
    const j = await r.json();
    const post = j.id ? await db.marketingPost.findUnique({ where: { id: j.id } }) : null;
    ok(r.status === 201 && post?.status === "draft" && post.sourceType === "deal_won" && post.sourceId === opp.id, "a won deal makes a draft post for Marketing");
    r = await a(`/api/opportunities/${opp.id}/suggest-post`, { method: "POST" });
    const j2 = await r.json();
    ok(j2.existing === true && j2.id === j.id, "asking again finds the same post");
    ok((await a(`/api/opportunities/${open.id}/suggest-post`, { method: "POST" })).status === 400, "a deal not yet won can't");
    ok((await f(`/api/opportunities/${opp.id}/suggest-post`, { method: "POST" })).status === 403, "freelancers can't");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const o of [opp, open]) if (o) {
      await db.marketingPost.deleteMany({ where: { sourceType: "deal_won", sourceId: o.id } }).catch(() => {});
      await db.opportunity.delete({ where: { id: o.id } }).catch(() => {});
    }
  }
});
