// Apps development stage 1 (15 Dec 2026): the 17 apps in the right groups and stages, checking an edit, the
// links between apps, the menu; then who may look and change through /api/apps/dev (the Apps tick to look,
// "Can act in the apps" to change), with every change in the history. The test app's changes are put back.
import { run } from "./lib.mjs";

export default async () => {
  const results = [];
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const C = await import("../lib/devAppsCore.ts");
  const N = await import("../lib/appsSpaceNav.ts");

  // ── The starting apps ──
  const S = C.DEV_APPS_SEED;
  const by = k => S.find(a => a.key === k);
  const inGroup = g => S.filter(a => a.group === g).map(a => a.name).join();
  ok(S.length === 17 && new Set(S.map(a => a.key)).size === 17, "17 apps, each once");
  ok(inGroup("shows") === "Ticketnest,Stagestruck,The Foyer,House Seats,Friend of the House", "Shows and audiences: the five");
  ok(inGroup("events") === "The Laminate,Crew Tent,Fieldguide,Stage Door,Pitch List", "Events and on site: the five");
  ok(inGroup("kit") === "Show Ready,Bed & Boards,Prep Bay", "Kit and touring: the three");
  ok(inGroup("psg") === "PSG Hub,x-over,Stagecycle,Nightrun", "PSG products: the four");
  const stage = st => S.filter(a => a.stage === st).map(a => a.key).sort().join();
  ok(stage("launching") === "stagecycle,stagestruck,ticketnest", "Launching: Ticketnest, Stagestruck, Stagecycle (agreed 15 Dec)");
  ok(stage("live") === "psg-hub,stage-door" && stage("building") === "nightrun,x-over" && stage("on_hold") === "show-ready", "Live, Building and On hold as agreed");
  ok(S.filter(a => a.stage === "planning").length === 9 && stage("ideas") === "", "the 9 designed apps start in Planning");
  ok(S.every(a => C.STAGE_KEYS.includes(a.stage) && C.GROUP_KEYS.includes(a.group)), "every stage and group is a real one");
  ok(["ticketnest", "x-over", "stagecycle", "nightrun"].every(k => !by(k).iconUrl) && by("psg-hub").iconUrl === "/psg-logo.png" && S.filter(a => a.iconUrl?.startsWith("/app-icons/")).length === 12, "12 app icons; Ticketnest, x-over, Stagecycle and Nightrun show initials; PSG Hub the PSG logo");
  ok(C.initialsFor("Ticketnest", "TN") === "TN" && C.initialsFor("Friend of the House") === "FH" && C.initialsFor("Nightrun") === "NI" && C.initialsFor("x-over", "x") === "x", "initials");
  ok(by("ticketnest").company.startsWith("Ticketnest Ltd") && by("psg-hub").repo === "TPD-PSG/psg-hub", "company and repo come through");

  // ── Stages and links ──
  ok(C.nextStage("planning") === "building" && C.nextStage("launching") === "live" && C.nextStage("live") === null && C.nextStage("on_hold") === "planning", "Move to next stage");
  ok(C.linksFor("the-foyer").map(l => `${l.dir}:${l.other}`).join() === "in:ticketnest,out:friend-of-the-house", "The Foyer's links both ways");
  ok(C.DEV_LINKS.every(l => by(l.from) && by(l.to)), "every link is between real apps");

  // ── Checking an edit (untrusted) ──
  const p = b => C.parseDevAppPatch(b);
  ok(p({ stage: "live" }).patch?.stage === "live" && p({ stage: "designed" }).error === "Unknown stage", "stage must be one of the six");
  ok(p({ group: "kit" }).patch?.group === "kit" && p({ group: "other" }).error, "group must be one of the four");
  ok(p({ name: "  " }).error === "An app needs a name", "a name can't be cleared");
  ok(p({ liveUrl: "javascript:alert(1)" }).error && p({ liveUrl: "https://user:pw@x.app" }).error && p({ liveUrl: "https://www.x-over.app/" }).patch.liveUrl === "https://www.x-over.app" && p({ testUrl: "" }).patch.testUrl === null, "links: https only, no passwords; empty clears");
  ok(p({ repo: "https://github.com/TPD-PSG/psg-hub.git" }).patch.repo === "TPD-PSG/psg-hub" && p({ repo: "not a repo" }).error, "repo: a GitHub link becomes owner/name");
  ok(p({ domains: "Ticketnest.uk, https://www.ticketnest.uk/x, ticketnest.uk" }).patch.domains === JSON.stringify(["ticketnest.uk", "www.ticketnest.uk"]) && p({ domains: "not a domain" }).error, "domains cleaned, repeats dropped, junk refused");
  ok(p({ whatItDoes: "<b>x</b>\u0000y" }).patch.whatItDoes === "<b>x</b> y" && p({ evil: 1 }).error === "Nothing to save" && p(null).error, "text kept as text; unknown fields ignored");
  ok(p({ colour: "red" }).error && p({ colour: "#1FA6A0" }).patch.colour === "#1FA6A0" && p({ pinned: "yes" }).patch.pinned === false, "colour and pinned checked");
  ok(C.describeChange({ stage: "planning", name: "A" }, { stage: "building", name: "A" }) === "Stage: Planning → Building" && C.describeChange({ pinned: false }, { pinned: true }) === "Pinned" && C.describeChange({ name: "A" }, { name: "A" }) === "", "history lines say what changed, nothing when nothing did");

  // ── The menu ──
  const nav = N.appsDevNav("/spaces/apps", [{ key: "ticketnest", name: "Ticketnest" }]);
  ok(nav.dev.map(i => i.label).join() === "All apps,Shows and audiences,Events and on site,Kit and touring,PSG products" && nav.dev[1].href === "/spaces/apps/apps/group/shows", "DEVELOPMENT: All apps and the four groups");
  ok(nav.pinned.length === 1 && nav.pinned[0].href === "/spaces/apps/apps/app/ticketnest", "PINNED apps link to their pages");

  // ── Stage 2: roadmaps ──
  const { readFileSync } = await import("node:fs");
  const R = b => C.parseRoadmapItem(b, true);
  ok(R({ title: "Checkout" }).patch?.column === "later" && R({ title: "x", column: "now" }).patch.column === "now", "a new item goes to Later unless a column is given");
  ok(R({ title: " " }).error === "An item needs a title" && R({ title: "x", column: "soon" }).error && C.parseRoadmapItem({ column: "done" }).patch.column === "done", "titles needed, only Now/Next/Later/Done");
  ok(R({ title: "x", label: "Blocked: bank account not open yet and more words here" }).patch.label.length === 40, "status labels kept short");
  ok(Object.keys(C.WHITEBOARDS).length === 17 && S.every(a => C.WHITEBOARDS[a.key]?.startsWith("https://claude.ai/artifact/")), "every app has its Whiteboard linked");
  for (const k of ["psg-hub", "x-over", "nightrun"]) {
    const raw = JSON.parse(readFileSync(new URL(`../content/app-roadmaps/${k}.json`, import.meta.url), "utf8"));
    const imp = C.parseRoadmapImport(raw, k);
    const cols = new Set(imp?.items.map(i => i.column));
    ok(imp && imp.items.length === raw.items.length && imp.items.length >= 20 && ["now", "next", "later", "done"].every(c => cols.has(c)) && raw.whiteboard === C.WHITEBOARDS[k], `${k}: the Whiteboard copy is ready (${imp?.items.length} items, every row valid)`);
  }
  ok(C.parseRoadmapImport({ app: "x-over", items: [] }, "nightrun") === null && C.parseRoadmapImport({ app: "nightrun", items: [{ title: "" }, { title: "ok", column: "now" }] }, "nightrun").items.length === 1, "a copy for another app is refused; bad rows dropped");

  // ── Stage 3: work and briefs ──
  const Wk = (b, c = false) => C.parseWorkItem(b, c);
  ok(Wk({ title: "Checkout 2" }, true).patch?.status === "to_plan" && Wk({ title: " " }, true).error === "Work needs a title" && Wk({ status: "shipped" }).error, "new work goes to To plan; title needed; only the five columns");
  ok(Wk({ plannedWeek: "2026-12-17" }).patch.plannedWeek.toISOString().slice(0, 10) === "2026-12-14" && Wk({ plannedWeek: "next week" }).error, "a planned week is stored as its Monday");
  ok(Wk({ stageNo: 4, stageOf: 3 }).error && Wk({ stageNo: 1.5 }).error && Wk({ estimateWeeks: -1 }).error && Wk({ estimateWeeks: "1.25" }).patch.estimateWeeks === 1.3, "stages whole and in range; weeks 0–52");
  const longBrief = "Goal\n\n  - keep indents\r\n" + "x".repeat(100);
  ok(Wk({ brief: longBrief }).patch.brief.includes("\n  - keep indents\n") && Wk({ brief: "x".repeat(60_001) }).error && Wk({ brief: "  " }).patch.brief === null, "a brief keeps its lines and indents; 60,000 characters at most");
  ok(C.mondayOf("2026-12-20") === "2026-12-14" && C.mondayOf("2026-12-14") === "2026-12-14" && C.weekText("2026-12-14", new Date("2026-12-16T10:00:00Z")) === "This week" && C.weekText("2026-12-21", new Date("2026-12-16T10:00:00Z")) === "Next week" && C.weekText("2027-01-04", new Date("2026-12-16T10:00:00Z")) === "Week of 4 Jan", "weeks run Monday to Sunday");
  ok(C.weeksTaken("2026-12-01", "2026-12-15") === 2 && C.weeksTaken("2026-12-01", "2026-12-02") === 0.5 && C.weeksTaken("2026-12-01", "2026-12-12") === 1.5, "weeks taken to the nearest half week");
  const cb = C.briefForClaude({ name: "Ticketnest", repo: "TPD-PSG/ticketnest", testUrl: null, liveUrl: "https://ticketnest.co.uk" }, { title: "Checkout 2", brief: "Build the Square payment.", stageNo: 2, stageOf: 3, roadmapTitle: "Checkout", plannedWeek: null });
  ok(cb.startsWith("# Ticketnest: Checkout 2 (stage 2 of 3)") && cb.includes("Repo: https://github.com/TPD-PSG/ticketnest") && cb.includes("Roadmap item: Checkout") && !cb.includes("Test site") && cb.endsWith("Build the Square payment."), "Copy for Claude Code: app, repo, links, then the brief");

  // ── Through the API (needs the dev server) ──
  const api = await run("apps-dev", async ({ db, users, login, anon, check, results: r }) => {
    const member = users.find(u => u.role === "member");
    const admin = await login("test-admin@example.test");
    await check("anon", "GET /api/apps/dev (sent to sign in)", anon("/api/apps/dev"), 307);
    await check("member", "GET without the Apps tick", (await login(member.email))("/api/apps/dev"), 403);
    await check("client", "GET /api/apps/dev", (await login("test-client@example.test"))("/api/apps/dev"), 403);
    const res = await admin("/api/apps/dev");
    const list = await res.json().catch(() => null);
    r.push(`${res.status === 200 && list?.apps?.length >= 17 && list.canManage === true ? "PASS" : "FAIL"}  admin      sees every app (${list?.apps?.length})`);
    const foyer = await db.devApp.findUnique({ where: { key: "the-foyer" } });
    if (!foyer) { r.push("FAIL  The Foyer is missing"); return; }
    try {
      // Apps tick but not "Can act in the apps": may look, not change
      await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["apps"], allProductions: false }) } });
      const m = await login(member.email);
      await check("member", "GET one app with the Apps tick", m("/api/apps/dev/the-foyer"), 200);
      await check("member", "PATCH without Can act in the apps", m("/api/apps/dev/the-foyer", { method: "PATCH", body: JSON.stringify({ stage: "building" }) }), 403);
      await check("admin", "PATCH a stage that isn't one", admin("/api/apps/dev/the-foyer", { method: "PATCH", body: JSON.stringify({ stage: "designed" }) }), 400);
      await check("admin", "PATCH an app that doesn't exist", admin("/api/apps/dev/zz-nope", { method: "PATCH", body: JSON.stringify({ stage: "live" }) }), 404);
      const moved = await admin("/api/apps/dev/the-foyer", { method: "PATCH", body: JSON.stringify({ stage: foyer.stage === "building" ? "planning" : "building", nextMilestone: "ZZ pilot venue" }) });
      const after = await db.devApp.findUnique({ where: { key: "the-foyer" } });
      r.push(`${moved.status === 200 && after.stage !== foyer.stage && after.nextMilestone === "ZZ pilot venue" ? "PASS" : "FAIL"}  admin      moves an app and sets its milestone`);
      const log = await db.devAppLog.findFirst({ where: { appId: foyer.id }, orderBy: { id: "desc" } });
      r.push(`${log?.detail.includes("Stage:") && log.detail.includes("ZZ pilot venue") && log.userName && log.source === "hub" ? "PASS" : "FAIL"}  the change is in the history with who made it`);

      // Stage 2: roadmap items
      const rm = "/api/apps/dev/the-foyer/roadmap";
      await check("member", "GET the roadmap with the Apps tick", m(rm), 200);
      await check("member", "add a roadmap item without Can act", m(rm, { method: "POST", body: JSON.stringify({ title: "ZZ no" }) }), 403);
      await check("admin", "add an item with no title", admin(rm, { method: "POST", body: JSON.stringify({ title: "" }) }), 400);
      const a1 = await (await admin(rm, { method: "POST", body: JSON.stringify({ title: "ZZ seat ordering", column: "next" }) })).json();
      const a2 = await (await admin(rm, { method: "POST", body: JSON.stringify({ title: "ZZ bar screen", column: "now", label: "Building" }) })).json();
      r.push(`${a1.item?.column === "next" && a2.item?.label === "Building" ? "PASS" : "FAIL"}  admin      adds items to Next and Now`);
      await check("admin", "move an item to Now", admin(`${rm}/${a1.item.id}`, { method: "PATCH", body: JSON.stringify({ column: "now" }) }), 200);
      await check("admin", "put Now in a new order", admin(`${rm}/order`, { method: "POST", body: JSON.stringify({ column: "now", ids: [a1.item.id, a2.item.id] }) }), 200);
      const nowList = (await (await admin(rm)).json()).items.filter(i => i.column === "now" && i.title.startsWith("ZZ"));
      r.push(`${nowList.map(i => i.title).join() === "ZZ seat ordering,ZZ bar screen" ? "PASS" : "FAIL"}  the order sticks (${nowList.map(i => i.title).join()})`);
      await check("admin", "an item from another app can't be changed", admin(`/api/apps/dev/x-over/roadmap/${a1.item.id}`, { method: "PATCH", body: JSON.stringify({ column: "done" }) }), 404);
      await check("admin", "no Whiteboard copy for The Foyer yet", admin(`${rm}/whiteboard`, { method: "POST" }), 409);
      await check("member", "remove without Can act", m(`${rm}/${a2.item.id}`, { method: "DELETE" }), 403);
      await check("admin", "remove an item", admin(`${rm}/${a2.item.id}`, { method: "DELETE" }), 200);
      const rlog = await db.devAppLog.findMany({ where: { appId: foyer.id, action: "roadmap" }, orderBy: { id: "desc" }, take: 3 });
      r.push(`${rlog.some(l => l.detail.includes('removed "ZZ bar screen"')) && rlog.some(l => l.detail.includes("from Next to Now")) ? "PASS" : "FAIL"}  roadmap changes are in the history`);
      // Bringing the Nightrun Whiteboard in, once (put back afterwards)
      const nr = await db.devApp.findUnique({ where: { key: "nightrun" } });
      if (nr && !nr.roadmapMovedAt) {
        try {
          const first = await admin("/api/apps/dev/nightrun/roadmap/whiteboard", { method: "POST" });
          const body = await first.json().catch(() => ({}));
          r.push(`${first.status === 200 && body.added >= 20 ? "PASS" : "FAIL"}  admin      brings Nightrun's Whiteboard in (${body.added} items)`);
          await check("admin", "…but never twice", admin("/api/apps/dev/nightrun/roadmap/whiteboard", { method: "POST" }), 409);
        } finally {
          await db.devRoadmapItem.deleteMany({ where: { appId: nr.id, source: "whiteboard" } });
          await db.devApp.update({ where: { id: nr.id }, data: { roadmapMovedAt: null } });
          await db.devAppLog.deleteMany({ where: { appId: nr.id, userId: { in: users.map(u => u.id) } } });
        }
      } else r.push("PASS  (Nightrun's Whiteboard already brought in here: import not re-tested)");

      // Stage 3: work items with briefs
      const wk = "/api/apps/dev/the-foyer/work";
      await check("member", "GET the work board with the Apps tick", m(wk), 200);
      await check("member", "add work without Can act", m(wk, { method: "POST", body: JSON.stringify({ title: "ZZ no" }) }), 403);
      const xr = await db.devRoadmapItem.findFirst({ where: { app: { key: { not: "the-foyer" } } } });
      if (xr) await check("admin", "link work to another app's roadmap item", admin(wk, { method: "POST", body: JSON.stringify({ title: "ZZ wrong link", roadmapItemId: xr.id }) }), 400);
      const ri = await (await admin(rm, { method: "POST", body: JSON.stringify({ title: "ZZ checkout", column: "now" }) })).json();
      const w1 = await (await admin(wk, { method: "POST", body: JSON.stringify({ title: "ZZ checkout 2", roadmapItemId: ri.item.id, stageNo: 2, stageOf: 3, plannedWeek: "2026-12-23", estimateWeeks: 1 }) })).json();
      r.push(`${w1.item?.roadmapTitle === "ZZ checkout" && w1.item?.plannedWeek === "2026-12-21" && w1.item?.status === "to_plan" ? "PASS" : "FAIL"}  admin      adds work linked to a roadmap item, week of 21 Dec`);
      const brief = "Goal: take payment by Square.\n\nDone when: a test card payment goes through.";
      await check("admin", "save a brief on the work item", admin(`${wk}/${w1.item.id}`, { method: "PATCH", body: JSON.stringify({ brief, status: "ready" }) }), 200);
      await check("admin", "mark it building", admin(`${wk}/${w1.item.id}`, { method: "PATCH", body: JSON.stringify({ status: "building" }) }), 200);
      const done = await (await admin(`${wk}/${w1.item.id}`, { method: "PATCH", body: JSON.stringify({ status: "done" }) })).json();
      r.push(`${done.item?.brief === brief && done.item?.startedAt && done.item?.doneAt && done.item?.actualWeeks === 0.5 ? "PASS" : "FAIL"}  the brief is kept; Building starts the clock, Done works out the weeks (${done.item?.actualWeeks})`);
      const back = await (await admin(`${wk}/${w1.item.id}`, { method: "PATCH", body: JSON.stringify({ status: "testing" }) })).json();
      r.push(`${back.item?.doneAt === null && back.item?.startedAt ? "PASS" : "FAIL"}  moving back out of Done clears the done date`);
      await check("admin", "work from another app can't be changed", admin(`/api/apps/dev/x-over/work/${w1.item.id}`, { method: "PATCH", body: JSON.stringify({ status: "done" }) }), 404);
      await check("admin", "put Testing in order", admin(`${wk}/order`, { method: "POST", body: JSON.stringify({ status: "testing", ids: [w1.item.id] }) }), 200);
      await check("member", "remove work without Can act", m(`${wk}/${w1.item.id}`, { method: "DELETE" }), 403);
      await admin(`${rm}/${ri.item.id}`, { method: "DELETE" });
      const kept = await db.devWorkItem.findUnique({ where: { id: w1.item.id } });
      r.push(`${kept && kept.roadmapItemId === null ? "PASS" : "FAIL"}  removing the roadmap item keeps the work (unlinked)`);
      await check("admin", "remove work", admin(`${wk}/${w1.item.id}`, { method: "DELETE" }), 200);
      const wlog = await db.devAppLog.findMany({ where: { appId: foyer.id, action: "work" }, orderBy: { id: "desc" }, take: 8 });
      r.push(`${wlog.some(l => l.detail.includes('saved the brief for "ZZ checkout 2"')) && wlog.some(l => l.detail.includes("from Building to Done")) ? "PASS" : "FAIL"}  work changes are in the history`);
    } finally {
      await db.devWorkItem.deleteMany({ where: { appId: foyer.id, title: { startsWith: "ZZ" } } });
      await db.devRoadmapItem.deleteMany({ where: { appId: foyer.id, title: { startsWith: "ZZ" } } });
      await db.devApp.update({ where: { id: foyer.id }, data: { stage: foyer.stage, nextMilestone: foyer.nextMilestone, stageChangedAt: foyer.stageChangedAt } });
      await db.devAppLog.deleteMany({ where: { appId: foyer.id, createdAt: { gte: new Date(Date.now() - 10 * 60_000) }, userId: { in: users.map(u => u.id) } } });
    }
  });
  return [...results, ...api];
};
