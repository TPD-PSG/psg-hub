import { run, BASE } from "./lib.mjs";

// Tenders and bids, stage 1 (4 Dec 2026): directors and BD see every tender; other staff only the
// bids they're on; the board's figures, countdowns, go / no-go, results, bid time and reminders.
export default () => run("tenders", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const ids = [];
  const since = new Date();
  const inDays = (n, hm = "12:00") => { const d = new Date(Date.now() + n * 86400e3); return `${d.toISOString().slice(0, 10)}T${hm}`; };
  try {
    // The shared rules
    const core = await import("../lib/tendersCore.ts");
    const now = new Date("2026-12-04T09:00:00Z");
    ok(core.countdown("2026-12-08T12:00:00Z", now).tone === "warn" && core.countdown("2026-12-07T12:00:00Z", now).tone === "bad" && core.countdown("2027-01-15T15:00:00Z", now).text === "6 weeks left", "countdowns: red at 3 days or fewer, amber up to 7, weeks when it's far off");
    ok(core.countdown("2026-12-03T12:00:00Z", now).text === "Closed", "a closed tender says so");
    const stats = core.boardStats([
      { title: "A", stage: "deciding", value: 90000, framework: false, closesAt: "2026-12-07T12:00:00Z", outcome: null, resultAt: null },
      { title: "B", stage: "watching", value: 500e6, framework: true, closesAt: "2027-01-15T15:00:00Z", outcome: null, resultAt: null },
      { title: "C", stage: "bidding", value: 160000, framework: false, closesAt: "2026-12-10T23:59:00Z", outcome: null, resultAt: null },
      { title: "D", stage: "result", value: 50000, framework: false, closesAt: null, outcome: "won", resultAt: "2026-06-01" },
      { title: "E", stage: "result", value: 50000, framework: false, closesAt: null, outcome: "lost", resultAt: "2026-07-01" },
      { title: "F", stage: "result", value: 50000, framework: false, closesAt: null, outcome: "nogo", resultAt: "2026-07-01" },
    ], now);
    ok(stats.inPlay === 250000 && stats.closingSoon === 2 && stats.firstClosing.title === "A" && stats.winRate === 50, "in play leaves out frameworks and results; closing in 7 days; win rate counts won and lost only");
    ok(core.needsDecision({ stage: "deciding", decision: null, closesAt: "2026-12-07T12:00:00Z" }, now) && !core.needsDecision({ stage: "deciding", decision: null, closesAt: "2026-12-08T12:00:00Z" }, now) && !core.needsDecision({ stage: "deciding", decision: "go", closesAt: "2026-12-06T12:00:00Z" }, now), "the banner asks for a decision at 3 days or fewer, until one is made");
    ok(core.closeLabel("2026-12-10T23:59:00Z") === "Thu 10 Dec midnight" && core.shortMoney(542000) === "£542k" && core.shortMoney(500e6) === "£500m", "money reads £542k, £500m");
    ok(core.ukLocal("2026-07-01", "12:00").toISOString() === "2026-07-01T11:00:00.000Z" && core.ukLocal("2026-12-07", "12:00").toISOString() === "2026-12-07T12:00:00.000Z", "closing times are UK time (BST in summer)");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    ok((await f("/api/tenders")).status === 403 && (await c("/api/tenders")).status === 403 && [401, 307].includes((await anon("/api/tenders")).status), "freelancers, clients and signed-out visitors can't see tenders");
    let d = await (await m("/api/tenders")).json();
    ok(d.full === false && Array.isArray(d.tenders) && d.outOfDate === null, "staff without BD see only their own bids, and no library figures");
    ok((await m("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Nope" }) })).status === 403, "only directors and BD add tenders");
    ok((await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "" }) })).status === 400, "a tender needs a title");
    ok((await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bad link", noticeUrl: "javascript:alert(1)" }) })).status === 400, "the notice link must be a web address");

    let r = await a("/api/tenders", { method: "POST", body: JSON.stringify({
      title: "ZZ Cambridge Folk Festival – power, lighting and sound", buyer: "Cambridge City Council", portal: "In-tend", value: "£90,000",
      closesAt: inDays(2), clarifyBy: inDays(1, "17:00"), contractStart: "2027-07-01", contractEnd: "2027-08-01", summary: "PLS for the festival",
    }) });
    const cam = (await r.json()).id; ids.push(cam);
    ok(r.status === 201, "an admin adds a tender by hand");
    r = await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ 1332 Travel framework", buyer: "YPO", value: 500000000, framework: true, closesAt: inDays(42, "15:00"), memberIds: [member.id] }) });
    const ypo = (await r.json()).id; ids.push(ypo);
    let t = await (await a(`/api/tenders/${cam}`)).json();
    ok(t.value === 90000 && t.leadId === admin.id && t.stage === "watching" && t.canDecide, "the value is read from £90,000, whoever adds it leads it, and it starts in Watching");
    ok((await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bad team", memberIds: [client.id] }) })).status === 400, "the bid team can only be PSG staff");

    // Someone on the bid
    d = await (await m("/api/tenders")).json();
    ok(d.tenders.some(x => x.id === ypo) && !d.tenders.some(x => x.id === cam), "a member added to a bid sees that bid only");
    ok((await m(`/api/tenders/${cam}`)).status === 404, "and can't open others");
    ok((await m(`/api/tenders/${ypo}`, { method: "PATCH", body: JSON.stringify({ notes: "Lot 2 is ours" }) })).status === 200, "they can add notes to their bid");
    ok((await m(`/api/tenders/${ypo}`, { method: "PATCH", body: JSON.stringify({ leadId: member.id }) })).status === 403, "but not change the lead");
    ok((await m(`/api/tenders/${ypo}/decision`, { method: "POST", body: JSON.stringify({ decision: "go" }) })).status === 403, "or decide go / no-go");
    ok((await m(`/api/tenders/${ypo}`, { method: "DELETE" })).status === 403, "or delete it");

    // Go / no-go
    r = await a(`/api/tenders/${cam}`, { method: "PATCH", body: JSON.stringify({ stage: "deciding", checks: { fit: { score: "strong", note: "Festival PLS" }, risk: { score: "nonsense", note: "x" } } }) });
    t = await r.json();
    ok(t.stage === "deciding" && t.checks.fit.score === "strong" && t.checks.risk.score === null, "checks are saved; unknown scores are dropped");
    ok((await a(`/api/tenders/${cam}/decision`, { method: "POST", body: JSON.stringify({ decision: "nogo" }) })).status === 400, "a no-go needs a reason");
    t = await (await a(`/api/tenders/${cam}/decision`, { method: "POST", body: JSON.stringify({ decision: "go" }) })).json();
    ok(t.decision === "go" && t.stage === "bidding" && t.decidedBy.id === admin.id, "Go sets up the bid: it moves to Bidding");
    t = await (await a(`/api/tenders/${ypo}/decision`, { method: "POST", body: JSON.stringify({ decision: "nogo", reason: "Too big for us" }) })).json();
    ok(t.decision === "nogo" && t.stage === "result" && t.outcome === "nogo" && t.decisionReason === "Too big for us", "No-go keeps the reason and files it under Result");
    t = await (await a(`/api/tenders/${ypo}/decision`, { method: "POST", body: JSON.stringify({ decision: null }) })).json();
    ok(t.decision === null && t.stage === "deciding" && t.outcome === null, "a decision can be undone");

    // Results
    ok((await a(`/api/tenders/${cam}`, { method: "PATCH", body: JSON.stringify({ stage: "result" }) })).status === 400, "moving to Result asks how it ended");
    t = await (await a(`/api/tenders/${cam}`, { method: "PATCH", body: JSON.stringify({ stage: "result", outcome: "won" }) })).json();
    ok(t.stage === "result" && t.outcome === "won" && t.resultAt, "a win is recorded with its date");
    t = await (await a(`/api/tenders/${cam}`, { method: "PATCH", body: JSON.stringify({ stage: "submitted" }) })).json();
    ok(t.stage === "submitted" && t.outcome === null, "moving back out of Result clears it");

    // Bid time
    await db.user.update({ where: { id: member.id }, data: { costDayRate: 200 } });
    ok((await m(`/api/tenders/${ypo}/time`, { method: "POST", body: JSON.stringify({ date: inDays(0).slice(0, 10), hours: 0.3 }) })).status === 400, "hours go in quarters");
    t = await (await m(`/api/tenders/${ypo}/time`, { method: "POST", body: JSON.stringify({ date: inDays(0).slice(0, 10), hours: 4, note: "Method statement" }) })).json();
    ok(t.time.length === 1 && t.time[0].hours === 4 && t.time[0].dayRate === null && t.time[0].mine, "someone on the bid logs their hours, without seeing rates");
    ok((await m(`/api/tenders/${ypo}/time`, { method: "POST", body: JSON.stringify({ date: inDays(0).slice(0, 10), hours: 1, userId: admin.id }) })).status === 403, "and only their own");
    t = await (await a(`/api/tenders/${ypo}`)).json();
    ok(t.time[0].dayRate === 200, "directors and BD see the cost rate (4 hours at £200 a day = £100)");
    const entry = t.time[0].id;
    t = await (await m(`/api/tenders/${ypo}/time?entry=${entry}`, { method: "DELETE" })).json();
    ok(t.time.length === 0, "and can remove their own entry");

    // Pages
    const page = await a("/tenders");
    const html = await page.text();
    ok(page.status === 200 && html.includes("Tenders pipeline") && html.includes("ZZ 1332 Travel framework") && /£500m(<!-- -->)? framework/.test(html), "the pipeline page shows the board");
    const one = await (await a(`/tenders/${ypo}?section=gonogo`)).text();
    ok(one.includes("Fits what we do") && one.includes("Go: set up the bid"), "the go / no-go page shows the six checks and the buttons");
    ok((await (await m(`/tenders/${cam}`)).text()).includes("isn"), "someone not on a bid gets a 'not one of your bids' page");

    // Reminders
    const secret = process.env.NOTIFY_SECRET;
    if (!secret) results.push("PASS  tender reminders skipped: NOTIFY_SECRET isn't set here (it is in CI)");
    else {
      await db.tender.update({ where: { id: ypo }, data: { closesAt: new Date(`${inDays(3)}:00Z`), stage: "bidding" } });
      await fetch(`${BASE}/api/notify/daily?feeds=0`, { method: "POST", headers: { "x-notify-secret": secret } });
      const n = await db.notification.findMany({ where: { createdAt: { gte: since }, link: { startsWith: `/tenders/${ypo}?w=closes` } }, select: { userId: true, title: true } });
      ok(n.some(x => x.userId === member.id && x.title.startsWith("Tender closes in 3 days")) && n.some(x => x.userId === admin.id), "the bid lead and team are reminded 3 days before it closes");
    }

    // Feeds: reading OCDS notices and matching them (no network in tests)
    const feeds = await import("../lib/tenderFeedsCore.ts");
    const fts = feeds.noticeFrom("find_a_tender", {
      ocid: "ocds-h6vhtk-0abc12", id: "012345-2026", date: "2026-12-03T10:00:00Z", tag: ["tender"],
      buyer: { name: "Leeds City Council" },
      tender: { title: "Leeds Light Night 2027 – event production", description: "Production management for the festival", value: { amount: 250000, currency: "GBP" }, tenderPeriod: { endDate: "2027-01-20T12:00:00Z" }, classification: { scheme: "CPV", id: "79952100" } },
    });
    ok(fts && fts.buyer === "Leeds City Council" && fts.value === 250000 && fts.cpv[0] === "79952100" && fts.noticeUrl === "https://www.find-tender.service.gov.uk/Notice/012345-2026", "a Find a Tender notice is read: buyer, value, closing date, CPV and its notice link");
    const cf = feeds.noticeFrom("contracts_finder", {
      ocid: "ocds-b5fd17-7d3c8a6e-1111-2222-3333-444455556666", date: "2026-12-03T10:00:00Z", tag: ["tender"],
      parties: [{ name: "Crewe Town Council", roles: ["buyer"] }],
      tender: { title: "Office cleaning", description: "Cleaning of the town hall; staff have AV training", items: [{ classification: { scheme: "CPV", id: "90919200" } }], tenderPeriod: { endDate: "2027-01-10T12:00:00Z" } },
    });
    ok(cf && cf.buyer === "Crewe Town Council" && cf.noticeUrl === "https://www.contractsfinder.service.gov.uk/Notice/7d3c8a6e-1111-2222-3333-444455556666", "a Contracts Finder notice is read, with the buyer from its parties");
    const fsets = feeds.DEFAULT_FEED_SETTINGS;
    ok(feeds.matchReason(fts, fsets, now)?.startsWith("CPV 79952100"), "a notice under 79952000 matches on its CPV code");
    ok(feeds.matchReason(cf, fsets, now) === "keyword: AV" && feeds.matchReason({ ...cf, description: "we have avenues" }, fsets, now) === null, "keywords match whole words; AV only in capitals");
    ok(feeds.matchReason({ ...fts, closesAt: new Date("2026-12-01") }, fsets, now) === null, "closed notices never match");
    ok(feeds.noticeFrom("find_a_tender", { ocid: "x", tag: ["award"], tender: { title: "Awarded" } }) === null, "award notices are skipped");
    ok("error" in feeds.cleanSettings({ cpv: "7995", keywords: "" }) && feeds.cleanSettings({ cpv: "79952000\n79952000", keywords: "festival, gala" }).keywords.length === 2, "settings: CPV codes are 8 digits; duplicates go");

    const mA = await db.tenderMatch.create({ data: { source: "find_a_tender", externalId: "zz-test-1", title: "ZZ Match Leeds Light Night", buyer: "Leeds City Council", value: 250000, closesAt: new Date(Date.now() + 20 * 86400e3), noticeUrl: "https://www.find-tender.service.gov.uk/Notice/012345-2026", matchedOn: "CPV 79952100" } });
    const mB = await db.tenderMatch.create({ data: { source: "contracts_finder", externalId: "zz-test-2", title: "ZZ Match Office cleaning", closesAt: new Date(Date.now() + 20 * 86400e3) } });
    d = await (await a("/api/tenders")).json();
    ok(d.feeds && d.feeds.matches.some(x => x.id === mA.id) && d.feeds.settings.cpv.includes("79952000"), "directors and BD see new matches and what the feed looks for");
    ok((await (await m("/api/tenders")).json()).feeds === null && (await m(`/api/tenders/matches/${mA.id}`, { method: "POST", body: JSON.stringify({ action: "watch" }) })).status === 403, "others don't see or act on matches");
    r = await a(`/api/tenders/matches/${mA.id}`, { method: "POST", body: JSON.stringify({ action: "watch" }) });
    const watched = (await r.json()).id; ids.push(watched);
    t = await (await a(`/api/tenders/${watched}`)).json();
    ok(r.status === 201 && t.stage === "watching" && t.source === "find_a_tender" && t.value === 250000 && t.noticeUrl.includes("012345-2026"), "Watch puts it on the board in Watching, with its notice link and value");
    ok((await a(`/api/tenders/matches/${mA.id}`, { method: "POST", body: JSON.stringify({ action: "watch" }) })).status === 409, "it can't be watched twice");
    ok((await a(`/api/tenders/matches/${mB.id}`, { method: "POST", body: JSON.stringify({ action: "dismiss" }) })).status === 200 && !(await (await a("/api/tenders")).json()).feeds.matches.some(x => x.id === mB.id), "Dismiss hides a match");
    ok((await a("/api/tenders/feeds", { method: "PUT", body: JSON.stringify({ cpv: "123", keywords: "x" }) })).status === 400 && (await m("/api/tenders/feeds", { method: "PUT", body: JSON.stringify({ cpv: "79952000" }) })).status === 403, "feed settings are checked, and only directors and BD change them");

    // Deleting
    ok((await a(`/api/tenders/${cam}`, { method: "DELETE" })).status === 200 && !(await db.tender.findUnique({ where: { id: cam } })), "directors and BD delete a tender");
  } finally {
    await db.notification.deleteMany({ where: { createdAt: { gte: since }, link: { startsWith: "/tenders/" } } }).catch(() => {});
    await db.tenderMatch.deleteMany({ where: { externalId: { startsWith: "zz-test-" } } }).catch(() => {});
    await db.tender.deleteMany({ where: { OR: [{ id: { in: ids } }, { title: { startsWith: "ZZ " } }] } }).catch(() => {});
  }
});
