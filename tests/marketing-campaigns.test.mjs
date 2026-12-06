import { run } from "./lib.mjs";
import { cleanDay, campaignInput, monthSpan, barIn, stateOn, matchCampaign, campaignLines } from "../lib/marketingCampaignCore.ts";
import { botPrompt } from "../lib/marketingBotCore.ts";

// Marketing stage 2d (6 Dec 2026): the campaign planner. Campaigns run between two UK days for some
// brands and channels; posts link to one; the bot hears about running campaigns and links a draft
// only when exactly one fits. Claude isn't called here.
export default () => run("marketing-campaigns", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Mc${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const KEYS = ["linkedin", "instagram", "blog", "google_ads"];

  // ── The rules ───────────────────────────────────────────────────────────
  ok(cleanDay("2027-02-28") === "2027-02-28" && cleanDay("2027-02-30") === null && cleanDay("28/02/2027") === null, "dates must be real days");
  const good = { name: " Panto slots ", startDate: "2027-01-10", endDate: "2027-02-05", brandIds: [1, 1, 2], channels: ["linkedin"] };
  const g = campaignInput(good, KEYS);
  ok(g.data?.name === "Panto slots" && g.data.brandIds.join() === "1,2", "a campaign is tidied");
  ok("error" in campaignInput({ ...good, endDate: "2027-01-09" }, KEYS) && "error" in campaignInput({ ...good, brandIds: [] }, KEYS) && "error" in campaignInput({ ...good, channels: ["fax"] }, KEYS) && "error" in campaignInput({ ...good, name: "" }, KEYS), "it needs a name, a brand, known channels and to end after it starts");
  ok("error" in campaignInput({ ...good, endDate: "2028-03-01" }, KEYS), "and runs for a year at most");
  ok(JSON.stringify(monthSpan("2028-02")) === JSON.stringify({ first: "2028-02-01", last: "2028-02-29", days: 29 }) && monthSpan("2028-13") === null, "months know their length, leap years too");
  ok(JSON.stringify(barIn(good, "2027-01")) === JSON.stringify({ from: 10, to: 31, before: false, after: true }) && JSON.stringify(barIn(good, "2027-02")) === JSON.stringify({ from: 1, to: 5, before: true, after: false }) && barIn(good, "2027-03") === null, "a campaign's bar is clipped to the month and shows it carries on");
  ok(stateOn(good, "2027-01-09") === "planned" && stateOn(good, "2027-02-05") === "running" && stateOn(good, "2027-02-06") === "finished", "planned, running, finished");
  const cs = [
    { id: 1, name: "A", goal: null, startDate: "2027-01-01", endDate: "2027-01-31", brandIds: [1], channels: ["linkedin"] },
    { id: 2, name: "B", goal: "Sell", startDate: "2027-01-15", endDate: "2027-01-20", brandIds: [1], channels: [] },
  ];
  ok(matchCampaign(cs, { brandId: 1, channel: "linkedin", day: "2027-01-05" }) === 1, "a draft that fits one campaign is linked to it");
  ok(matchCampaign(cs, { brandId: 1, channel: "linkedin", day: "2027-01-16" }) === null, "when two fit, it's left for a person to choose");
  ok(matchCampaign(cs, { brandId: 1, channel: "instagram", day: "2027-01-16" }) === 2 && matchCampaign(cs, { brandId: 2, channel: "linkedin", day: "2027-01-05" }) === null, "channels and brands must match (no channels = any)");
  const prompt = botPrompt({ name: "PSG", voice: null, guidance: null, channels: ["linkedin"] }, "2027-01-11", [], [], [], campaignLines(cs));
  ok(/Campaigns running this week/.test(prompt) && /B \(2027-01-15 to 2027-01-20\): Sell/.test(prompt) && !/Campaigns/.test(botPrompt({ name: "PSG", voice: null, guidance: null, channels: ["linkedin"] }, "2027-01-11", [], [], [])), "the bot is told about running campaigns, and nothing when there are none");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, color: "#123456" } });
  const other = await db.marketingBrand.create({ data: { name: `${tag} Other` } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/campaigns?month=2099-05")).status === 403, "staff without Marketing can't see campaigns");
    ok((await a("/api/marketing/campaigns?month=May")).status === 400, "the planner needs a month");
    ok((await send(a, "/api/marketing/campaigns", "POST", { ...good, name: `${tag} bad`, brandIds: [999999] })).status === 400, "brands must be real");
    let r = await send(a, "/api/marketing/campaigns", "POST", { name: `${tag} Spring`, goal: "Fill the build calendar", startDate: "2099-04-20", endDate: "2099-05-10", brandIds: [ours.id], channels: ["linkedin", "google_ads"] });
    const c = await json(r);
    ok(r.status === 201 && c.brandIds[0] === ours.id && c.channels.includes("google_ads"), "a campaign is planned");

    const post = await db.marketingPost.create({ data: { title: `${tag} post`, status: "draft", channel: "linkedin", brandId: ours.id, scheduledAt: new Date("2099-05-02T09:00:00Z") } });
    r = await send(a, `/api/marketing/${post.id}`, "PUT", { campaignId: c.id });
    ok(r.status === 200 && (await json(r)).campaign?.name === `${tag} Spring`, "a post is linked to the campaign in the editor");
    ok((await send(a, `/api/marketing/${post.id}`, "PUT", { campaignId: 99999999 })).status === 400, "only to a campaign that exists");
    ok((await json(await a(`/api/marketing?campaignId=${c.id}`))).some(p => p.id === post.id), "posts can be listed by campaign");

    const may = await json(await a("/api/marketing/campaigns?month=2099-05"));
    const row = may.campaigns.find(x => x.id === c.id);
    ok(may.days === 31 && row?.posts?.draft === 1, "the month planner shows it with its posts counted by status");
    ok(!(await json(await a("/api/marketing/campaigns?month=2099-06"))).campaigns.some(x => x.id === c.id), "and not in a month it doesn't run in");
    const detail = await json(await a(`/api/marketing/campaigns/${c.id}`));
    ok(detail.goal === "Fill the build calendar" && detail.posts.length === 1, "opening it shows its goal and posts");

    ok((await send(a, `/api/marketing/campaigns/${c.id}`, "PUT", { endDate: "2099-04-01" })).status === 400, "a change must still make sense");
    r = await send(a, `/api/marketing/campaigns/${c.id}`, "PUT", { endDate: "2099-05-31", brandIds: [ours.id, other.id] });
    ok(r.status === 200 && (await json(r)).endDate === "2099-05-31", "it can be changed");

    // Deleting keeps the posts
    ok((await send(a, `/api/marketing/campaigns/${c.id}`, "DELETE")).status === 200 && (await db.marketingPost.findUnique({ where: { id: post.id } })).campaignId === null, "deleting a campaign keeps its posts, unlinked");
  } finally {
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingCampaign.deleteMany({ where: { name: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
  }
});
