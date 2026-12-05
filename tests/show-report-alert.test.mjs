import { run } from "./lib.mjs";

// "A show report came in" notification (5 Dec 2026): the title and summary the show's team gets in
// the Hub, by email, WhatsApp or Teams. Nothing here calls Claude or sends anything.
export default () => run("show-report-alert", async ({ results, users, login, anon }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { reportAlert, noteSections } = await import("../lib/showReportAlertCore.ts");
  const { NOTIFY_KINDS } = await import("../lib/notifyKinds.ts");
  const { templateParams } = await import("../lib/whatsappRules.ts");
  const { hubCard } = await import("../lib/teamsRules.ts");

  const notes = `**Timings**
House open: 18:55  FOH clearance: 19:30
Act 1: 19:32 – 20:35 (63m)

**General**
Good show. Ella covered Aurora.

**Technical – Sound**
Mic 4 crackled in Act 2, swapped at interval.

**Health & Safety / Incidents**
Audience member fainted in row F, St John's attended.`;
  const a = reportAlert("Sleeping Beauty", { id: 42, reportDate: "2026-12-04T19:30:00Z", venue: "Harrow Arts Centre", performance: "Evening", performanceNumber: 3, attendance: 412, houseCapacity: 500, runningTime: "2:24", playingTime: "2:03", notes }, 7);

  ok(a.title === "Sleeping Beauty: show report, Fri 4 Dec" && a.title.length <= 60, "the title names the show and the day, short enough for WhatsApp");
  const lines = a.body.split("\n");
  ok(lines[0] === "Harrow Arts Centre", "the venue comes first, under the show and date");
  ok(lines[1] === "Show 3, Evening, House 412/500 (82%), running 2:24, playing 2:03.", "then the show number, house and times");
  ok(lines[2].startsWith("Health & Safety / Incidents: Audience member fainted") && lines[3].startsWith("General: Good show"), "health & safety comes first, then general notes");
  ok(!a.body.includes("House open") && a.body.includes("Technical – Sound: Mic 4"), "timings are left out (they're in the first line); other departments follow");
  ok(a.link === "/productions/7?section=reports&report=42", "it links to that report on the show's Reports tab");
  ok(noteSections("").length === 0 && reportAlert("X", { id: 1, reportDate: "2026-12-04" }, 1).body === "No notes in the report.", "an empty report still says so");

  const kind = NOTIFY_KINDS.find(k => k.key === "show_report");
  ok(kind && kind.audience === "staff" && kind.needs?.module === "productions" && !kind.hub && !kind.email && !kind.whatsapp && !kind.teams, "it's a choice each person turns on (off everywhere to start)");

  const [waTitle, waText] = templateParams(a.title, a.body, a.link, "https://hub.example.test");
  ok(waTitle === a.title && waText.includes("House 412/500") && waText.includes("fainted") && waText.endsWith("/productions/7?section=reports&report=42"), "the WhatsApp message keeps the numbers and the safety note, with the link");
  const card = hubCard(a, "https://hub.example.test");
  const text = card.body.find(b => b.text?.startsWith("Harrow Arts Centre")).text;
  ok(text.includes("(63m)") === false && text.includes("\n\nHealth & Safety"), "the Teams card keeps each section on its own line");

  // ── "All shows I can see" (6 Dec 2026) ───────────────────────────────────
  const { watcherSees } = await import("../lib/showReportAlertCore.ts");
  const w = (o = {}) => ({ role: "member", allProductions: true, reportsHidden: false, limit: null, ...o });
  ok(watcherSees({ ...w(), role: "admin", allProductions: false, limit: [9] }, 3), "an admin who picks all shows gets every show");
  ok(watcherSees(w(), 3) && watcherSees(w(), null), "staff who can open every show get each one");
  ok(!watcherSees(w({ allProductions: false }), 3), "…but not staff who only see their teams' shows");
  ok(watcherSees(w({ limit: [3, 4] }), 3) && !watcherSees(w({ limit: [4] }), 3) && !watcherSees(w({ limit: [4] }), null), "…only shows in the companies they can see");
  ok(!watcherSees(w({ reportsHidden: true }), 3) && !watcherSees(w({ role: "client" }), 3) && !watcherSees(w({ role: "freelancer" }), 3), "…never with the Reports tab hidden, and never clients or freelancers");

  const S = "/api/notifications/settings";
  const [, , member, admin] = users;
  const m = await login(member.email), ad = await login(admin.email);
  const patch = (who, body) => who(S, { method: "PATCH", body: JSON.stringify(body) });
  const ms = await (await m(S)).json(), as0 = await (await ad(S)).json();
  ok(ms.canAllShows === false && as0.canAllShows === true && as0.showReportsAll === false, "only someone who can open every show is offered the choice; it starts on their own shows");
  ok((await patch(m, { showReportsAll: true })).status === 403 && (await patch(m, { showReportsAll: false })).status === 200, "someone limited to their teams can't pick all shows");
  const on = await patch(ad, { showReportsAll: true });
  ok(on.status === 200 && (await on.json()).showReportsAll === true, "an admin can switch to every show");
  ok((await patch(ad, { showReportsAll: "yes" })).status === 400 && [401, 302, 307].includes((await anon(S, { method: "PATCH", body: "{}" })).status), "odd values and signed-out calls are refused");
  ok((await (await patch(ad, { showReportsAll: false })).json()).showReportsAll === false, "…and back to their own shows");

  // ── Filed as soon as it arrives (6 Dec 2026) ─────────────────────────────
  const { needsRenewal, watchResource, validationReply, WATCH_DAYS } = await import("../lib/mailWatchCore.ts");
  const now = new Date("2026-12-06T12:00:00Z");
  ok(!needsRenewal("2026-12-08T12:00:00Z", now) && needsRenewal("2026-12-07T06:00:00Z", now) && needsRenewal("not a date", now), "Microsoft's watch is renewed when under a day is left");
  ok(WATCH_DAYS * 24 * 60 < 10080, "…asking for less than Microsoft's 7-day limit for mail");
  ok(watchResource("reports@example.test") === "users/reports@example.test/mailFolders('inbox')/messages", "it watches new emails in the reports inbox");
  ok(validationReply("https://h.example.test/x?validationToken=abc%20123") === "abc 123" && validationReply("https://h.example.test/x") === null, "Microsoft's set-up check gets its token back");
  // Only the safe calls: a real one would start the import, which never runs off the live Hub
  const W = "/api/show-reports/mail-webhook";
  const v = await anon(`${W}?validationToken=hello-from-microsoft`, { method: "POST" });
  ok(v.status === 200 && (await v.text()) === "hello-from-microsoft" && /text\/plain/.test(v.headers.get("content-type") ?? ""), "the webhook answers Microsoft's check without a sign-in");
  const bad = await anon(W, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value: [{ clientState: "guess" }] }) });
  ok(bad.status === 202, "a message without our secret is quietly accepted and ignored");
  ok((await anon(W, { method: "POST", body: "not json" })).status === 202, "…and so is nonsense");
});
