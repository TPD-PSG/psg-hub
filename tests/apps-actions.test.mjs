// PSG Apps wave 2 (13 Dec 2026): who may act and sign in, Apps spaces only for Apps viewers, the space's menu,
// checking an action against what the app offers, the apps' replies (untrusted), look-up across apps, health,
// failed payments, the summary email and Finance's app revenue. Plain rules only; no server needed.
export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const P = await import("../lib/permissions.ts");
  const F = await import("../lib/appsFeedCore.ts");
  const A = await import("../lib/appsActionsCore.ts");
  const S = await import("../lib/appsSummaryCore.ts");
  const R = await import("../lib/appsRevenueCore.ts");
  const N = await import("../lib/appsSpaceNav.ts");
  const K = await import("../lib/notifyKinds.ts");

  // ── Who may ──
  const p = o => JSON.stringify({ modules: ["apps"], allProductions: false, ...o });
  ok(P.canManageApps("admin", null) && P.canSupportSignIn("admin", null), "admins can act and sign in");
  ok(P.canManageApps("member", p({ appsManage: true })) && !P.canManageApps("member", p({})) && !P.canManageApps("member", JSON.stringify({ modules: [], appsManage: true })), "staff act only with Apps and Can act in the apps");
  ok(P.canSupportSignIn("member", p({ appsSupportSignIn: true })) && !P.canSupportSignIn("member", p({ appsManage: true })) && !P.canSupportSignIn("member", JSON.stringify({ modules: [], appsSupportSignIn: true })), "signing in is its own tick, and needs Apps too");
  ok(!["client", "freelancer", "crew", undefined].some(r => P.canManageApps(r, p({ appsManage: true, appsSupportSignIn: true })) || P.canSupportSignIn(r, p({ appsManage: true, appsSupportSignIn: true }))), "nobody else, even ticked");
  ok(!P.parsePerms(null).appsManage && !P.parsePerms(null).appsSupportSignIn, "never on by default");

  // ── Apps spaces and their menu ──
  const sp = [{ slug: "psg-apps", kind: "apps" }, { slug: "tws", kind: "workshop" }, { slug: "rentals", kind: "rentals" }];
  ok(N.visibleSpaces(sp, false).map(s => s.slug).join() === "tws,rentals", "an Apps space is hidden from people without Apps");
  ok(N.visibleSpaces(sp, true).map(s => s.slug).join() === "tws,rentals,psg-apps", "…and shown last for those with it");
  ok(N.spaceKindAllowed("workshop", false) && N.spaceKindAllowed(undefined, false) && !N.spaceKindAllowed("apps", false), "other spaces are unchanged");
  const nav = N.appsSpaceNav("/spaces/psg-apps", false).map(i => i.label);
  ok(nav.join() === "Home,Inbox,Customers,Failed payments,Health,Revenue,Summary emails", "the Apps space's menu");
  ok(N.appsSpaceNav("/spaces/psg-apps", true).some(i => i.label === "New account" && i.href === "/spaces/psg-apps/apps/new-account"), "New account only for those who can act");
  ok(K.NOTIFY_KINDS.find(k => k.key === "app_failed_payment")?.needs?.module === "apps", "failed-payment notifications only reach Apps viewers");

  // ── Checking an action ──
  const xo = F.APPS.find(a => a.key === "x-over");
  const rid = "3f2b8c1e-7a4d-4e5f-9b6a-1c2d3e4f5a6b";
  const offered = A.parseActions([
    { key: "reply", label: "Reply", needsText: true, textLabel: "Your reply" },
    { key: "resolve", label: "Resolve" },
    { key: "extend-trial", label: "Extend trial", fields: [{ key: "days", label: "Days", type: "number", required: true }, { key: "until", label: "Until", type: "date", required: false }] },
    { key: "change-plan", label: "Change plan", fields: [{ key: "plan", label: "Plan", type: "select", options: [{ key: "pro", label: "Pro" }], required: true }] },
    { key: "suspend", label: "Suspend", needsText: true, danger: true },
    { key: "bad key!", label: "x" }, { key: "resolve", label: "dupe" }, { label: "no key" },
  ]);
  ok(offered.map(a => a.key).join() === "reply,resolve,extend-trial,change-plan,suspend" && offered[4].danger === true, "the app's actions: bad and repeated ones dropped");
  const chk = (b, t = "ticket-1") => A.checkActionBody({ requestId: rid, ...b }, offered, t);
  ok(chk({ action: "reply", text: "Hello\nthere", requestedBy: "Evil" }).ok && chk({ action: "reply", text: "Hello\nthere" }).body.text === "Hello\nthere" && !("requestedBy" in chk({ action: "reply", text: "x" }).body), "a reply keeps its lines; requestedBy from the browser is dropped");
  ok(chk({ action: "reply" }).field === "text" && chk({ action: "reply", text: "x".repeat(4001) }).field === "text", "a reply needs text, 4,000 characters at most");
  ok(!chk({ action: "delete-everything" }).ok && !chk({ action: "resolve", requestId: "nope" }).ok, "only actions the app offers now, with a real requestId");
  ok(chk({ action: "extend-trial", values: { days: "14", sneaky: "x" } }, "account-9").body.values.days === "14" && !("sneaky" in chk({ action: "extend-trial", values: { days: "14", sneaky: "x" } }, "account-9").body.values), "field values come through, unknown ones dropped");
  ok(chk({ action: "extend-trial", values: {} }).field === "days" && chk({ action: "extend-trial", values: { days: "lots" } }).field === "days" && chk({ action: "extend-trial", values: { days: "3", until: "31/12/2026" } }).field === "until", "required, number and date fields checked");
  ok(chk({ action: "change-plan", values: { plan: "gold" } }).field === "plan" && chk({ action: "change-plan", values: { plan: "pro" } }).ok, "select fields must be one of the options");
  ok(chk({ action: "resolve" }, "account-7").body.target === "account-7", "the target is the one the Hub checked, not the browser's");
  ok(A.isTargetId("ticket-1042") && A.isTargetId("account-17") && !A.isTargetId("../admin") && !A.isTargetId("a/b") && !A.isTargetId(""), "ids safe to put in a path");
  ok(A.checkSupportBody({ requestId: rid, reason: "  Ticket 1042  " }).reason === "Ticket 1042" && A.checkSupportBody({ requestId: rid, reason: "" }).field === "reason" && A.checkSupportBody({ requestId: rid, reason: "x".repeat(301) }).field === "reason", "a support sign-in needs a reason, 300 characters at most");
  ok(A.lookupQuery(" ab ") === "ab" && A.lookupQuery("a") === null && A.lookupQuery("x".repeat(101)) === null, "searches are 2 to 100 characters");

  // ── Replies (untrusted) ──
  const item = A.parseItemDetail({ id: "ticket-1", kind: "support", title: "Can't export", status: "Waiting for us", createdAt: "2026-12-12T09:00:00Z", url: "https://evil.example/", body: "a\u0007b",
    thread: [{ from: "customer", name: "Jo", at: "2026-12-12T09:00:00Z", text: "<script>x</script>" }, { from: "robot", name: "x", at: "2026-12-12T09:00:00Z", text: "x" }], actions: [{ key: "reply", label: "Reply", needsText: true }] }, xo);
  ok(item && item.url === "" && item.body === "a b" && item.thread.length === 1 && item.thread[0].text === "<script>x</script>" && item.actions.length === 1, "an item: links off the app dropped, control characters out, text stays text");
  ok(A.parseItemDetail({ title: "x" }, xo) === null, "an item without id or date is refused");
  const acc = A.parseAccountDetail({ id: "account-9", name: "Acme", type: "Trial", createdAt: "2026-12-01T00:00:00Z", openItems: 2, url: "https://www.x-over.app/admin/orgs/9", contacts: [{ name: "Jo", email: "jo@acme.test" }], bills: [{ id: "b1", period: "Dec 2026", status: "Failed", totalPence: 1200, url: "javascript:x" }], items: [], actions: [], suspended: "yes", supportAccess: { allowed: "true" } }, xo);
  ok(acc && acc.url.startsWith("https://www.x-over.app/") && !acc.bills[0].url && acc.suspended === false && acc.supportAccess.allowed === false, "an account: bad links dropped, flags only when exactly true");
  ok(A.parseSupportReply({ ok: true, url: "https://www.x-over.app/support/abc", expiresAt: "2026-12-13T10:05:00Z" }, xo, 200).ok && !A.parseSupportReply({ ok: true, url: "https://evil.example/abc" }, xo, 200).ok, "a sign-in link only on the app's own site");
  ok(A.parseActionReply({ ok: true, message: "Reply sent.", status: "Waiting for customer" }, xo, 200, []).status === "Waiting for customer" && A.parseActionReply({ ok: false, error: "Days 1 to 90", field: "days" }, xo, 400, ["days"]).field === "days" && A.parseActionReply({ ok: false, error: "x", field: "evil" }, xo, 400, ["days"]).field === undefined, "action replies: message and known fields only");
  ok(A.parseActionReply({ error: "trace" }, xo, 500, []).error.includes("returned 500") && A.parseActionReply({}, xo, 401, []).error.includes("refused"), "a 500's own words aren't shown");

  // ── Look-up across the apps ──
  const sd = F.APPS.find(a => a.key === "stage-door"), sc = F.APPS.find(a => a.key === "stagecycle");
  const hits = (app, list) => ({ key: app.key, name: app.name, colour: app.colour, ok: true, hits: A.parseLookup(list, app) });
  const res = [
    hits(xo, [{ id: "account-1", name: "Acme Theatre Ltd", type: "Paying", createdAt: "2026-01-01T00:00:00Z", openItems: 0, url: "https://www.x-over.app/a/1", matchedPeople: [{ name: "Jo", email: "Jo@Acme.test" }] }, { id: "account-1", name: "dupe" }, { id: "../x", name: "bad" }]),
    hits(sd, { hits: [{ id: "account-5", name: "The Acme Theatre", type: "Trial", createdAt: "2026-02-01T00:00:00Z", openItems: 1, url: "https://www.stage-door.app/a/5" }] }),
    hits(sc, [{ id: "account-8", name: "Other Co", type: "Free", matchedPeople: [{ name: "Jo", email: "jo@acme.test" }] }]),
    { key: "nightrun", name: "Nightrun", colour: "#FF8A3D", ok: false, reason: "Timed out" },
  ];
  ok(res[0].hits.length === 1 && res[1].hits.length === 1, "repeated and unsafe ids dropped; a { hits } reply is read too");
  const together = A.crossMatches(res);
  ok(together[0].by === "email" && together[0].hits.map(h => h.app).join() === "x-over,stagecycle", "the same email in two apps comes first");
  ok(together.some(g => g.by === "company" && g.hits.map(h => h.app).sort().join() === "stage-door,x-over"), "the same company (Ltd, The and case aside) in two apps");
  ok(!together.some(g => new Set(g.hits.map(h => h.app)).size < 2), "nothing found in only one app is grouped");

  // ── Feed: failed bills and health ──
  const bills = F.parseFailedBills([{ id: "f1", account: "Acme", accountId: "1", period: "Nov 2026", totalPence: 1200, failedAt: "2026-12-01T00:00:00Z", url: "https://evil.example/" }, { id: "f2", account: "Beta", totalPence: 500, failedAt: "2026-12-05T00:00:00Z", url: "https://www.x-over.app/b/2" }, { id: "f1", account: "dupe", totalPence: 1, failedAt: "2026-12-01T00:00:00Z" }, { id: "f3", account: "No amount", failedAt: "2026-12-01T00:00:00Z" }], xo);
  ok(bills.map(b => b.id).join() === "f2,f1" && bills[1].url === "", "failed bills: newest first, bad rows and links dropped");
  const h = F.parseHealth({ ok: true, app: "x-over", version: "abc1234def", startedAt: "2026-12-13T06:00:00Z", db: { ok: true, ms: 12.4 }, checks: [{ label: "Email", ok: true }, { label: 5, ok: true }], errors24h: 3 }, xo);
  ok(h && h.db.ms === 12 && h.checks.length === 1 && h.errors24h === 3 && F.parseHealth({ ok: true, app: "nightrun" }, xo) === null && F.parseHealth({ app: "x-over" }, xo) === null, "health: checked like everything else");

  // ── Summary email ──
  const at = "2026-12-14T08:00:00Z"; // a Monday, 08:00 London
  const ov = { generatedAt: at, apps: [
    { key: "x-over", name: "x-over", colour: "#E4572E", fetchedAt: at, ok: true, data: F.parseOverview({ version: 1, app: "x-over", inbox: [{ id: "s1", kind: "signup", title: "New org <b>", status: "New", createdAt: "2026-12-14T07:00:00Z", url: "https://www.x-over.app/s/1" }, { id: "s0", kind: "signup", title: "Old", status: "New", createdAt: "2026-12-01T07:00:00Z", url: "https://www.x-over.app/s/0" }], money: { thisMonth: { billedPence: 10000, paidPence: 8000 }, months: [] }, failedBills: [{ id: "f9", account: "Acme & Co", totalPence: 1200, failedAt: "2026-12-14T06:00:00Z" }] }, xo) },
    { key: "nightrun", name: "Nightrun", colour: "#FF8A3D", fetchedAt: at, ok: false, reason: "Timed out" },
  ] };
  const full = F.combine(ov.apps, new Date(at));
  const health = [{ key: "x-over", name: "x-over", colour: "#E4572E", checkedAt: at, ok: true, data: { ok: true, app: "x-over", startedAt: "", db: { ok: false, ms: 0 } } }];
  const s = S.buildSummary(full, health, "daily", new Date(at));
  ok(s.newSignups.length === 1 && s.waiting === 2 && s.failed.length === 1 && s.billedPence === 10000 && s.paidPence === 8000, "daily: sign-ups and failures since yesterday, everything waiting, this month's money");
  ok(s.down.length === 2 && s.down.some(d => d.startsWith("x-over (Database")) && s.down.some(d => d.startsWith("Nightrun")), "an app down by its health or not answering is named");
  // An app being built (Stagestruck) in the email: listed as being built, never "down", adds nothing
  const ssDef = F.APPS.find(a => a.key === "stagestruck");
  const withB = F.combine([...ov.apps, F.buildingResult(ssDef, new Date(at))], new Date(at));
  const sb = S.buildSummary(withB, [...health, F.buildingHealth(ssDef, new Date(at))], "daily", new Date(at));
  const sbApp = sb.apps.find(a => a.name === "Stagestruck");
  ok(sbApp && sbApp.building === true && sbApp.down === false && sb.down.length === 2 && !sb.down.some(d => d.startsWith("Stagestruck")) && sb.waiting === 2 && sb.billedPence === 10000, "summary: an app being built is never 'down' and adds nothing");
  const sbHtml = S.summaryHtml(sb, "https://hub.example/x", "https://hub.example/y");
  ok(sbHtml.includes("Stagestruck <span style=\"color:#5f626a\">(being built)</span>") && S.summarySubject(sb).includes("2 apps down"), "…the email says 'being built', not 'Token not set'");
  ok(A.appOf("stagestruck") === null && A.appOf("x-over") !== null, "acting in the apps: no such app while it's being built");
  ok(S.buildSummary(full, [], "weekly", new Date(at)).newSignups.length === 1 && S.buildSummary(full, [], "weekly", new Date("2026-12-20T08:00:00Z")).newSignups.length === 1, "weekly looks back seven days");
  const html = S.summaryHtml(s, "https://hub.example/spaces/psg-apps", "https://hub.example/spaces/psg-apps/apps/emails");
  ok(html.includes("New org &lt;b&gt;") && html.includes("Acme &amp; Co") && !html.includes("<b>\"") && S.summarySubject(s).includes("2 apps down"), "the email escapes what the apps send");
  ok(S.defaultPrefs("admin").daily === true && S.defaultPrefs("member").daily === false && S.parsePrefs('{"daily":false,"weekly":true}', "admin").weekly === true && S.parsePrefs("junk", "member").daily === false, "off by default except admins' daily; a saved choice wins");
  ok(JSON.stringify(S.dueNow(new Date("2026-12-14T07:29:00Z"), {})) === '{"daily":false,"weekly":false}' && JSON.stringify(S.dueNow(new Date("2026-12-14T07:31:00Z"), {})) === '{"daily":true,"weekly":true}', "Monday: nothing before 07:30, daily and weekly after");
  ok(!S.dueNow(new Date("2026-12-14T09:00:00Z"), { daily: "2026-12-14", weekly: "2026-12-14" }).daily && !S.dueNow(new Date("2026-12-13T09:00:00Z"), {}).daily && S.dueNow(new Date("2026-12-15T08:00:00Z"), {}).weekly === false, "once a day, weekdays only, weekly on Mondays");
  ok(S.dueNow(new Date("2026-06-15T06:31:00Z"), {}).daily === true && S.dueNow(new Date("2026-06-15T06:29:00Z"), {}).daily === false, "07:30 London in summer time too");

  // ── Finance: app revenue ──
  const months = ["2026-08", "2026-10", "2026-12"].map(m => ({ month: m, billedPence: 1000, paidPence: 900, owedPence: 100, failedPence: 0 }));
  const rr = R.revenueReport([
    { key: "x-over", name: "x-over", colour: "#E4572E", fetchedAt: at, ok: true, data: { ...full.apps[0].data, money: { recurringPence: 5000, thisMonth: months[2], months } } },
    { key: "nightrun", name: "Nightrun", colour: "#FF8A3D", fetchedAt: at, ok: false, reason: "Timed out" },
  ], new Date(at));
  ok(rr.months.join() === "2026-07,2026-08,2026-09,2026-10,2026-11,2026-12" && rr.apps[0].months.map(m => m.billedPence).join() === "0,1000,0,1000,0,1000", "six months, missing ones as 0");
  ok(rr.totals[5].billedPence === 1000 && rr.recurringPence === 5000 && rr.recurringPartial === true && rr.apps[1].ok === false, "totals across connected apps; a missing app makes recurring partial");
  const rb = R.revenueReport([
    { key: "x-over", name: "x-over", colour: "#E4572E", fetchedAt: at, ok: true, data: { ...full.apps[0].data, money: { recurringPence: 5000, thisMonth: months[2], months } } },
    F.buildingResult(ssDef, new Date(at)),
  ], new Date(at));
  ok(rb.recurringPartial === false && rb.recurringPence === 5000 && rb.totals[5].billedPence === 1000 && rb.apps[1].ok === false && rb.apps[1].building === true, "Finance: an app being built is listed as such and isn't 'partial'");
  ok(R.lastMonths(new Date("2027-01-15T00:00:00Z"), 3).join() === "2026-11,2026-12,2027-01", "months across the new year");
  return results;
};
