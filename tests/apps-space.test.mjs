// The Apps space (13 Dec 2026): who sees it, the menu item, checking an app's reply (untrusted), merging
// the inboxes and adding up the money. Plain rules only; no server needed.
export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { canSeeApps, parsePerms } = await import("../lib/permissions.ts");
  const C = await import("../lib/appsFeedCore.ts");
  const nav = await import("../lib/newLookNav.ts");

  // ── Who sees it ──
  const tick = JSON.stringify({ modules: ["finance", "apps"], allProductions: false });
  const noTick = JSON.stringify({ modules: ["finance"], allProductions: true });
  ok(canSeeApps("admin", null) && canSeeApps("admin", noTick), "admins always see Apps");
  ok(canSeeApps("member", tick) && !canSeeApps("member", noTick), "PSG staff only with the Apps tick");
  ok(!canSeeApps("member", null) && !parsePerms(null).modules.includes("apps"), "never on by default (nothing saved = no Apps)");
  ok(!canSeeApps("client", tick) && !canSeeApps("freelancer", tick) && !canSeeApps("crew", tick) && !canSeeApps(undefined, tick), "clients, freelancers and crew never, even ticked");
  ok(!canSeeApps("member", "not json") && !canSeeApps("member", "null") && !canSeeApps("member", "{}"), "broken permissions mean no Apps");
  // PSG Apps is its own space (13 Dec 2026): not in the Money group, but search still finds /apps for those who can see it
  const keys = v => nav.navFor(v).flatMap(g => g.items.map(i => i.key));
  ok(!keys({ role: "admin" }).includes("apps") && nav.navFor({ role: "admin" }).find(g => g.label === "Money")?.items.map(i => i.key).join() === "finance", "Apps is no longer in the Money group");
  const found = v => nav.navPages(nav.navFor(v), nav.searchExtras(v)).filter(p => p.href === "/apps" && p.words.includes("stagecycle")).length === 1;
  ok(found({ role: "admin" }) && found({ role: "member", permissions: tick }), "search finds PSG Apps (/apps) for admins and ticked staff");
  ok(!found({ role: "member", permissions: noTick }) && !found({ role: "freelancer", permissions: tick }) && !found({ role: "client", permissions: tick }), "…and not for anyone else");

  // ── Where each app is asked ──
  const xo = C.APPS.find(a => a.key === "x-over"), nr = C.APPS.find(a => a.key === "nightrun");
  ok(C.APPS.map(a => a.key).join() === "x-over,stage-door,stagecycle,nightrun", "four apps");
  ok(C.feedUrl(xo, {}) === "https://www.x-over.app/api/integrations/psg-hub/overview", "x-over's own address by default");
  ok(C.APPS.find(a => a.key === "stage-door").base === "https://www.stage-door.app", "Stage Door at www. (the bare domain redirects, and the Hub never follows redirects)");
  ok(C.feedUrl(xo, { APPS_FEED_URL_XOVER: "http://localhost:3005/" }) === "http://localhost:3005/api/integrations/psg-hub/overview", "APPS_FEED_URL_XOVER overrides it for local testing");
  ok(C.feedUrl(xo, { APPS_FEED_URL_XOVER: "javascript:alert(1)" }).startsWith("https://www.x-over.app/"), "a junk override is ignored");
  ok(C.APPS.map(a => `APPS_FEED_TOKEN_${a.env}`).join() === "APPS_FEED_TOKEN_XOVER,APPS_FEED_TOKEN_STAGE_DOOR,APPS_FEED_TOKEN_STAGECYCLE,APPS_FEED_TOKEN_NIGHTRUN", "token env names");
  ok(C.failReason({ noToken: true }) === "Token not set in the Hub" && C.failReason({ status: 401 }) === "App returned 401" && C.failReason({ timedOut: true }) === "Timed out", "the reasons on a card that isn't connected");

  // ── Checking a reply ──
  ok(C.safeAppUrl("https://www.x-over.app/admin/tickets/1", xo) && C.safeAppUrl("https://x-over.app/admin", xo), "links on the app's own host are kept (www. or not)");
  ok(!C.safeAppUrl("http://www.x-over.app/admin", xo) && !C.safeAppUrl("https://evil.example/admin", xo) && !C.safeAppUrl("https://www.x-over.app.evil.example/", xo) && !C.safeAppUrl("javascript:alert(1)", xo) && !C.safeAppUrl("https://user:pw@www.x-over.app/", xo) && !C.safeAppUrl("https://www.night-run.app/", xo), "anything else is dropped");
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((month, n) => ({ month, billedPence: 1000 * (n + 1), paidPence: 800 * (n + 1), owedPence: 200, failedPence: 0 }));
  const reply = (o = {}) => ({
    version: 1, app: "x-over", generatedAt: "2026-12-13T10:00:00Z", adminUrl: "https://www.x-over.app/admin",
    inbox: [
      { id: "ticket-1", kind: "support", title: "#1 Can't export", status: "Waiting for us", from: "Acme Ltd", createdAt: "2026-12-12T09:00:00Z", url: "https://www.x-over.app/admin/tickets/1" },
      { id: "bad-kind", kind: "nonsense", title: "x", status: "New", createdAt: "2026-12-12T09:00:00Z", url: "https://www.x-over.app/admin" },
      { id: "evil-link", kind: "idea", title: "<script>alert(1)</script>", status: "New", createdAt: "2026-12-13T08:00:00Z", url: "https://evil.example/" },
      { id: "ticket-1", kind: "support", title: "dupe", status: "New", createdAt: "2026-12-12T09:00:00Z", url: "https://www.x-over.app/admin" },
    ],
    counts: [{ key: "open", label: "Open tickets", value: 3, url: "https://www.x-over.app/admin/tickets" }, { key: "bad", label: "Bad", value: "3" }],
    customers: { paying: 12, trial: 3, total: 20, newThisMonth: 2 },
    money: { recurringPence: 45000, thisMonth: { billedPence: 6000, paidPence: 4800, owedPence: 1200, failedPence: 0 }, months, note: "Bills by period start." },
    extra: [{ title: "Haulage", rows: [{ label: "Billed", value: "£1,000" }, { label: 5, value: "x" }] }],
    ...o,
  });
  const p = C.parseOverview(reply(), xo);
  ok(p && p.inbox.length === 2 && p.inbox.map(i => i.id).join() === "ticket-1,evil-link", "unknown kinds and repeated ids are dropped");
  ok(p.inbox[1].url === "" && p.inbox[1].title === "<script>alert(1)</script>", "a link off the app's host is removed; text stays text (React escapes it)");
  ok(p.counts.length === 1 && p.counts[0].url === "https://www.x-over.app/admin/tickets", "a count that isn't a number is dropped");
  ok(p.extra.length === 1 && p.extra[0].rows.length === 1 && p.money.note === "Bills by period start.", "extra panels and the money note come through, bad rows dropped");
  ok(C.parseOverview(reply({ app: "nightrun" }), xo) === null && C.parseOverview(reply({ version: 2 }), xo) === null && C.parseOverview("nope", xo) === null && C.parseOverview(null, xo) === null, "a reply for another app, another version or not an object is refused");
  const thin = C.parseOverview({ version: 1, app: "nightrun", money: { recurringPence: "lots" } }, nr);
  ok(thin && thin.money.recurringPence === null && thin.money.thisMonth.billedPence === 0 && thin.inbox.length === 0 && thin.adminUrl === "", "missing parts become empty, not errors");

  // ── All the apps together ──
  const at = "2026-12-13T10:00:00Z";
  const r = (app, data) => ({ key: app.key, name: app.name, colour: app.colour, fetchedAt: at, ok: true, data });
  const nrData = C.parseOverview({ ...reply({ app: "nightrun", adminUrl: "https://www.night-run.app/admin" }), inbox: [{ id: "s-1", kind: "signup", title: "New haulier", status: "Pending approval", createdAt: "2026-12-12T12:00:00Z", url: "https://www.night-run.app/admin/s/1" }], money: { recurringPence: null, thisMonth: {}, months: [] } }, nr);
  const all = C.combine([r(xo, p), r(nr, nrData), { key: "stage-door", name: "Stage Door", colour: "#FFB020", fetchedAt: at, ok: false, reason: "Timed out" }], new Date(at));
  ok(all.inbox.map(i => i.id).join() === "evil-link,s-1,ticket-1" && all.inbox[1].app === "nightrun" && all.inbox[1].colour === "#FF8A3D", "every inbox merged, newest first, with the app's colour");
  ok(all.totals.recurringPence === 45000 && all.totals.recurringPartial === true, "recurring adds up what's known and says when an app couldn't say");
  ok(all.totals.paying === 24 && all.totals.trial === 6 && all.totals.waiting === 3 && all.totals.connected === 2, "paying, trials and items waiting across connected apps; a failed app doesn't stop the rest");
  ok(Number.isInteger(all.totals.recurringPence), "money stays whole pence");
  const bars = C.barScale(months);
  ok(bars.length === 6 && bars[5].billed === 100 && bars[5].paid === 80 && bars[0].billed === 17, "bars are scaled to the biggest month");
  ok(C.barScale([{ month: "2026-12", billedPence: 0, paidPence: 0, owedPence: 0, failedPence: 0 }])[0].billed === 0, "an empty month has no bar");
  const now = new Date(at);
  ok(C.ageText("2026-12-13T09:59:30Z", now) === "just now" && C.ageText("2026-12-13T09:55:00Z", now) === "5 minutes ago" && C.ageText("2026-12-13T07:00:00Z", now) === "3 hours ago" && C.ageText("2026-12-12T09:00:00Z", now) === "yesterday" && C.ageText("2026-12-11T09:00:00Z", now) === "2 days ago", "ages read '2 days ago' style");
  return results;
};
