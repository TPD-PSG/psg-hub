import { run, BASE } from "./lib.mjs";

// Marketing module stage 1a (6 Dec 2026): brands, channels, approvers, monthly ad caps, bot rules,
// posts as one brand on one channel, who can see what, and the new Marketing page. No Claude calls.
export default () => run("marketing-brands", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const tag = `Mk${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const setPerms = p => db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify(p) } });
  const settingsBefore = await db.marketingSettings.findUnique({ where: { id: 1 } });
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  let entity = null;
  try {
    const a = await login(admin.email);
    const f = await login(free.email);

    // ── Who gets in ───────────────────────────────────────────────────────
    let r = await a("/api/marketing/brands");
    let body = await json(r);
    const names = (body.brands ?? []).map(b => b.name);
    ok(r.status === 200 && ["PSG", "The Workshop Stoke", "PSG Rentals & Crew"].every(n => names.includes(n)), "the three starting brands are there");
    ok(body.brands?.find(b => b.name === "PSG")?.channels.some(c => c.platform === "linkedin" && c.status === "not_connected"), "with their channels, not yet connected");
    ok((await f("/api/marketing/brands")).status === 403, "freelancers can't open Marketing");
    let m = await login(member.email);
    ok((await m("/api/marketing/brands")).status === 403, "nor staff without the Marketing section");
    r = await fetch(`${BASE}/marketing`, { headers: { cookie: m.cookie }, redirect: "manual" });
    ok([307, 308].includes(r.status), "and the Marketing page sends them home");
    await setPerms({ modules: ["productions", "marketing"], allProductions: false });
    m = await login(member.email);
    ok((await m("/api/marketing/brands")).status === 200, "staff with Marketing can see the brands");
    const psg = body.brands.find(b => b.name === "PSG");
    ok((await send(m, `/api/marketing/brands/${psg.id}`, "PUT", { voice: "x" })).status === 403, "but only admins change them");

    // ── Brands ────────────────────────────────────────────────────────────
    ok((await send(a, "/api/marketing/brands", "POST", { name: "" })).status === 400, "a brand needs a name");
    ok((await send(a, "/api/marketing/brands", "POST", { name: `${tag} Brand`, channels: ["myspace"] })).status === 400, "channels must be real ones");
    ok((await send(a, "/api/marketing/brands", "POST", { name: `${tag} Brand`, approverIds: [free.id] })).status === 400, "approvers must be PSG staff");
    r = await send(a, "/api/marketing/brands", "POST", { name: `${tag} Brand`, color: "#112233", voice: "Warm", channels: ["linkedin", "instagram"], approverIds: [member.id] });
    const brand = await json(r);
    ok(r.status === 201 && brand.id, "an admin adds a brand");
    let mine = (await json(await a("/api/marketing/brands"))).brands.find(b => b.id === brand.id);
    ok(mine?.channels.length === 2 && mine.approvers[0]?.id === member.id, "with its channels and approver");
    const linkedinId = mine.channels.find(c => c.platform === "linkedin").id;
    r = await send(a, `/api/marketing/brands/${brand.id}`, "PUT", { channels: ["linkedin", "facebook"], voice: "Warm and short" });
    mine = (await json(await a("/api/marketing/brands"))).brands.find(b => b.id === brand.id);
    ok(r.status === 200 && mine.channels.map(c => c.platform).sort().join() === "facebook,linkedin" && mine.channels.find(c => c.platform === "linkedin").id === linkedinId && mine.voice === "Warm and short", "changing channels keeps the ones that stay");

    // ── Ad caps, month by month ───────────────────────────────────────────
    ok((await send(a, `/api/marketing/brands/${brand.id}/budget`, "PUT", { month: "2026-13", cap: 100 })).status === 400, "a cap needs a real month");
    ok((await send(a, `/api/marketing/brands/${brand.id}/budget`, "PUT", { month, cap: -5 })).status === 400, "and a sensible sum");
    ok((await send(m, `/api/marketing/brands/${brand.id}/budget`, "PUT", { month, cap: 100 })).status === 403, "only admins set caps");
    await send(a, `/api/marketing/brands/${brand.id}/budget`, "PUT", { month, cap: 250 });
    ok((await json(await a("/api/marketing/brands"))).brands.find(b => b.id === brand.id)?.cap === 250, "this month's cap shows on the brand");
    await send(a, `/api/marketing/brands/${brand.id}/budget`, "PUT", { month, cap: "" });
    ok((await json(await a("/api/marketing/brands"))).brands.find(b => b.id === brand.id)?.cap === null, "a blank cap removes it");

    // ── A division on its parent's accounts (Rentals & Crew on PSG's) ─────
    const rentals = (await json(await a("/api/marketing/brands"))).brands.find(b => b.name === "PSG Rentals & Crew");
    ok(rentals?.accountsFrom?.name === "PSG", "Rentals & Crew posts on PSG's accounts");
    const parent = await db.marketingBrand.create({ data: { name: `${tag} Parent`, channels: { create: [{ platform: "linkedin", status: "connected", accountName: "Parent page" }] } } });
    const div = await db.marketingBrand.create({ data: { name: `${tag} Division` } });
    ok((await send(a, `/api/marketing/brands/${div.id}`, "PUT", { accountsFromId: parent.id, channels: ["linkedin", "instagram"] })).status === 400, "a division can only use channels its parent has");
    ok((await send(a, `/api/marketing/brands/${div.id}`, "PUT", { accountsFromId: div.id })).status === 400, "not itself");
    ok((await send(a, `/api/marketing/brands/${div.id}`, "PUT", { accountsFromId: parent.id, channels: ["linkedin"] })).status === 200, "a division is set to post on its parent's accounts");
    const shown = (await json(await a("/api/marketing/brands"))).brands.find(b => b.id === div.id);
    ok(shown?.channels[0]?.status === "connected" && shown.channels[0].accountName === "Parent page", "its channels show the parent's connection");
    ok((await send(a, `/api/marketing/brands/${parent.id}`, "PUT", { accountsFromId: brand.id })).status === 400, "a brand others post through keeps its own accounts");
    const ov = await json(await a("/api/marketing/overview"));
    ok(ov.brands?.find(b => b.id === div.id)?.channels[0]?.status === "connected", "the Overview shows it the same way");

    // ── Bot rules ─────────────────────────────────────────────────────────
    ok((await send(m, "/api/marketing/settings", "PUT", { emailBatch: false })).status === 403, "only admins change the bot's rules");
    r = await send(a, "/api/marketing/settings", "PUT", { emailBatch: false });
    ok(r.status === 200 && (await json(r)).emailBatch === false && (await json(await m("/api/marketing/settings"))).emailBatch === false, "an admin can switch off the Friday email");

    // ── Posts: one brand, one channel, drafts only by hand ────────────────
    ok((await send(m, "/api/marketing", "POST", { title: `${tag} no brand`, channel: "linkedin" })).status === 400, "a post needs a brand");
    ok((await send(m, "/api/marketing", "POST", { title: `${tag} x`, brandId: brand.id })).status === 400, "and a channel");
    ok((await send(m, "/api/marketing", "POST", { title: `${tag} x`, brandId: brand.id, channel: "myspace" })).status === 400, "a real one");
    const soon = new Date(); soon.setHours(12, 0, 0, 0);
    r = await send(m, "/api/marketing", "POST", { title: `${tag} Lyric build`, brandId: brand.id, channel: "linkedin", status: "approved", scheduledAt: soon.toISOString() });
    const post = await json(r);
    ok(r.status === 201 && post.status === "draft" && post.brand?.id === brand.id, "a new post is always a draft, whatever it asks for");
    r = await send(m, `/api/marketing/${post.id}`, "PUT", { status: "approved" });
    ok(r.status === 400 && /batch/i.test((await json(r)).error ?? ""), "it can't be approved by hand (only through the batch)");
    ok((await send(m, `/api/marketing/${post.id}`, "PUT", { status: "cancelled" })).status === 200, "but can be cancelled");
    await send(m, `/api/marketing/${post.id}`, "PUT", { status: "draft" });
    const week = await json(await a("/api/marketing/overview"));
    ok(week.week?.some(p => p.id === post.id) && week.counts?.draft >= 1, "Overview shows it in this week's schedule");

    const theirs = await db.marketingPost.create({ data: { title: `${tag} admin draft`, brandId: brand.id, channel: "facebook", status: "draft", createdByUserId: admin.id } });
    ok((await send(m, `/api/marketing/${theirs.id}`, "DELETE")).status === 403, "staff can't delete someone else's draft");
    const posted = await db.marketingPost.create({ data: { title: `${tag} posted`, brandId: brand.id, channel: "facebook", status: "posted" } });
    ok((await send(a, `/api/marketing/${posted.id}`, "PUT", { title: "x" })).status === 409, "a posted one can't be changed");
    ok((await send(a, `/api/marketing/${posted.id}`, "DELETE")).status === 409, "or deleted");

    // ── Companies: limited staff only see their company's brands ──────────
    entity = await db.entity.create({ data: { name: `${tag} Workshop` } });
    await send(a, `/api/marketing/brands/${brand.id}`, "PUT", { entityId: entity.id });
    await setPerms({ modules: ["productions", "marketing"], allProductions: false, entityIds: [entity.id] });
    m = await login(member.email);
    const seen = (await json(await m("/api/marketing/brands"))).brands?.map(b => b.id) ?? [];
    ok(seen.length === 1 && seen[0] === brand.id, "staff limited to a company only see its brand");
    const psgPost = await db.marketingPost.create({ data: { title: `${tag} psg only`, brandId: psg.id, channel: "linkedin", status: "draft" } });
    const list = await json(await m("/api/marketing"));
    ok(Array.isArray(list) && list.some(p => p.id === post.id) && !list.some(p => p.id === psgPost.id), "and only its posts");
    ok((await send(m, `/api/marketing/${psgPost.id}`, "PUT", { title: "x" })).status === 404, "another brand's post is out of reach");
    ok((await send(m, "/api/marketing", "POST", { title: `${tag} y`, brandId: psg.id, channel: "linkedin" })).status === 400, "and they can't post for another brand");
    ok((await send(m, `/api/marketing/${post.id}`, "DELETE")).status === 200, "they can delete their own draft");

    // ── The page and removing brands ──────────────────────────────────────
    const html = await (await fetch(`${BASE}/marketing`, { headers: { cookie: a.cookie } })).text();
    ok(/Brands, budgets &amp; approvers/.test(html) && /Scheduled this week/.test(html), "the Marketing page opens on the Overview with its tabs");
    ok((await fetch(`${BASE}/marketing?view=list`, { headers: { cookie: a.cookie } })).status === 200, "old links to the post list still work");
    r = await send(a, `/api/marketing/brands/${brand.id}`, "DELETE");
    ok((await json(r)).switchedOff === true && (await db.marketingBrand.findUnique({ where: { id: brand.id } }))?.active === false, "a brand with posts is switched off, not deleted");
    const empty = await json(await send(a, "/api/marketing/brands", "POST", { name: `${tag} Empty` }));
    await send(a, `/api/marketing/brands/${empty.id}`, "DELETE");
    ok(!(await db.marketingBrand.findUnique({ where: { id: empty.id } })), "one with no posts is removed");
  } finally {
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    if (entity) await db.entity.delete({ where: { id: entity.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
    if (settingsBefore) await db.marketingSettings.update({ where: { id: 1 }, data: { emailBatch: settingsBefore.emailBatch, creditDesigner: settingsBefore.creditDesigner, pauseMissedAds: settingsBefore.pauseMissedAds, stopAtCap: settingsBefore.stopAtCap } }).catch(() => {});
  }
});
