import { run } from "./lib.mjs";
import { cleanDrafts, nextWeekStart, ukTime, isMonday, batchEmail, botPrompt, creditText, MAX_PER_SOURCE } from "../lib/marketingBotCore.ts";

// Marketing module stage 1c (6 Dec 2026): the bot's rules, briefs, Hub ideas and batches. Claude is
// never called: the rules are checked directly, and the build route is only tried where it refuses
// before drafting (wrong person, bad week, approved week).
export default () => run("marketing-bot", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const tag = `Mb${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── The rules (no server) ───────────────────────────────────────────────
  ok(nextWeekStart(new Date("2026-12-10T22:00:00Z")) === "2026-12-14", "Thursday night builds the week starting next Monday");
  ok(nextWeekStart(new Date("2026-12-13T23:30:00Z")) === "2026-12-14", "late Sunday (UK) still means the coming Monday");
  ok(isMonday("2026-12-14") && !isMonday("2026-12-15") && !isMonday("14/12/2026"), "weeks start on a Monday");
  ok(ukTime("2026-12-14", 1, "09:30").toISOString() === "2026-12-15T09:30:00.000Z", "a winter time is GMT");
  ok(ukTime("2027-06-14", 0, "09:30").toISOString() === "2027-06-14T08:30:00.000Z", "a summer time is BST");
  const sources = [
    { key: "show_closed:1", type: "show_closed", id: 1, label: "Show", facts: "f", brandId: 1, productionId: 50, when: "", check: "Ask first" },
    { key: "brief:2", type: "brief", id: 2, label: "Brief", facts: "f", brandId: 1, productionId: null, when: "" },
  ];
  const assets = [
    { id: 10, title: "Set", needsCredit: true, creditLine: "Set design: A. Designer", productionId: 50 },
    { id: 11, title: "Other show", needsCredit: false, creditLine: null, productionId: 99 },
    { id: 12, title: "Logo", needsCredit: false, creditLine: null, productionId: null },
  ];
  const posts = [
    { source: "show_closed:1", channel: "linkedin", title: "T", caption: "Great run", assetIds: [10, 11, 12, 999], day: 1, time: "09:30" },
    { source: "nope:1", channel: "linkedin", caption: "made-up item" },
    { source: "brief:2", channel: "tiktok", caption: "channel the brand hasn't got" },
    { source: "brief:2", channel: "instagram", caption: "   " },
    { source: "brief:2", channel: "instagram", caption: "No time given", day: 9, time: "25:00" },
    ...Array.from({ length: 5 }, (_, i) => ({ source: "show_closed:1", channel: "instagram", caption: `extra ${i}` })),
  ];
  const clean = cleanDrafts({ posts }, { weekStart: "2026-12-14", channels: ["linkedin", "instagram"], sources, assets });
  const first = clean.find(c => c.sourceKey === "show_closed:1" && c.channel === "linkedin");
  ok(clean[0]?.sourceKey === "brief:2", "posts for briefs come first, so the brand's limit never drops them");
  ok(first?.assetIds.join() === "10,12", "only offered pictures from the same show (or the brand's own) are kept");
  ok(first?.caption.endsWith("Set design: A. Designer"), "the designer credit is added by code");
  ok(first?.notes === "Ask first", "the approver's reminder goes on the post");
  ok(!clean.some(c => c.sourceKey.startsWith("nope") || c.channel === "tiktok" || !c.caption.trim()), "unknown items, other channels and empty posts are dropped");
  const noTime = clean.find(c => c.caption === "No time given");
  ok(noTime && noTime.scheduledAt >= new Date("2026-12-14T00:00:00Z") && noTime.scheduledAt < new Date("2026-12-21T00:00:00Z"), "a bad day or time gets a slot inside the week");
  ok(clean.filter(c => c.sourceKey === "show_closed:1").length === MAX_PER_SOURCE, `no more than ${MAX_PER_SOURCE} posts per item`);
  ok(cleanDrafts("garbage", { weekStart: "2026-12-14", channels: ["linkedin"], sources, assets }).length === 0, "a broken reply saves nothing");
  ok(creditText([assets[0], assets[0]]) === "Set design: A. Designer", "a credit appears once");
  const prompt = botPrompt({ name: "PSG", voice: "Direct", guidance: null, channels: ["linkedin"] }, "2026-12-14", sources, assets, []);
  ok(prompt.includes("show_closed:1") && prompt.includes("#10") && !prompt.includes("#11"), "the bot is offered only that show's pictures");
  ok(prompt.indexOf("brief:2") < prompt.indexOf("show_closed:1") && prompt.includes("MUST DO FIRST"), "briefs are listed first, as must-dos");
  const mail = batchEmail({ weekStart: "2026-12-14", link: "https://x.test/m", brands: [{ name: "<b>PSG</b>", posts: 3 }] });
  ok(mail.subject.includes("3 posts") && mail.html.includes("&lt;b&gt;PSG") && !mail.html.includes("<b>PSG"), "the Friday email counts the posts and escapes names");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  try {
    const a = await login(admin.email);
    const brand = await db.marketingBrand.create({ data: { name: `${tag} Brand`, channels: { create: [{ platform: "linkedin" }] } } });

    // Briefs
    ok((await send(a, "/api/marketing/briefs", "POST", { text: "  " })).status === 400, "a brief needs words");
    let r = await send(a, "/api/marketing/briefs", "POST", { text: `${tag} Post about our new paint shop`, brandId: brand.id });
    const brief = await json(r);
    ok(r.status === 201 && (await json(await a("/api/marketing/briefs"))).some(b => b.id === brief.id), "a brief is saved for the next batch");
    ok((await send(a, "/api/marketing/briefs", "POST", { text: "x", brandId: 999999 })).status === 400, "for a real brand");

    // Ideas found in the Hub
    const show = await db.production.create({ data: { name: `${tag} Closing Show`, type: "Other", status: "closed", endDate: new Date() } });
    let ideas = await json(await a("/api/marketing/ideas"));
    const idea = Array.isArray(ideas) ? ideas.find(i => i.key === `show_closed:${show.id}`) : null;
    ok(idea?.what === "Show closed" && /sign-off/.test(idea.check ?? ""), "a show that just closed is an idea, flagged if not signed off");
    ok(!ideas.some(i => i.key === `brief:${brief.id}`), "briefs aren't listed as Hub ideas");
    await db.marketingPost.create({ data: { title: `${tag} used`, status: "draft", sourceType: "show_closed", sourceId: show.id } });
    ideas = await json(await a("/api/marketing/ideas"));
    ok(!ideas.some(i => i.key === `show_closed:${show.id}`), "once it has a post it isn't suggested again");

    // Batches: only the refusals (a real build would call Claude)
    const m0 = await login(member.email);
    ok((await m0("/api/marketing/batches")).status === 403, "staff without Marketing can't see batches");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "marketing"] }) } });
    const m = await login(member.email);
    ok((await m("/api/marketing/batches")).status === 200 && (await send(m, "/api/marketing/batches", "POST", {})).status === 403, "Marketing staff see batches but only admins run the bot by hand");
    ok((await send(m, `/api/marketing/briefs/${brief.id}`, "DELETE")).status === 403, "nor take back someone else's brief");
    ok((await send(a, "/api/marketing/batches", "POST", { weekStart: "2026-12-15" })).status === 400, "a week must start on a Monday");
    ok((await send(a, "/api/marketing/batches", "POST", { weekStart: "2020-01-06" })).status === 400, "a past week can't be built");
    const far = await db.marketingBatch.create({ data: { weekStart: "2099-01-05", approvedAt: new Date(), approvedById: admin.id } });
    await db.marketingPost.create({ data: { title: `${tag} in batch`, status: "in_batch", brandId: brand.id, batchId: far.id } });
    ok((await send(a, "/api/marketing/batches", "POST", { weekStart: "2099-01-05" })).status === 409, "an approved week can't be rebuilt");
    const list = await json(await a("/api/marketing/batches"));
    const row = list.batches?.find(b => b.id === far.id);
    ok(isMonday(list.nextWeek) && row?.counts?.in_batch === 1 && row.label.includes("Jan"), "the batch list shows the week and its posts");
    ok((await send(a, `/api/marketing/briefs/${brief.id}`, "DELETE")).status === 200, "the writer can take a brief back");
    const f = await login(free.email);
    ok((await f("/api/marketing/ideas")).status === 403, "freelancers can't see ideas");
  } finally {
    await db.marketingPost.deleteMany({ where: { OR: [{ title: { startsWith: tag } }, { brand: { name: { startsWith: tag } } }] } });
    await db.marketingBrief.deleteMany({ where: { text: { startsWith: tag } } });
    await db.marketingBatch.deleteMany({ where: { weekStart: "2099-01-05" } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.production.deleteMany({ where: { name: { startsWith: tag } } });
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
  }
});
