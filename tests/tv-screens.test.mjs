import { run } from "./lib.mjs";
import { isNight, pageList, screenFields, hm, buildWeek, buildCrew, weekFrom, isOffice, sortBuilds, dueState, storageSites } from "../lib/tvScreenCore.ts";

// TV screens (14 Dec 2026): stage 1, screens in Admin and the screen's own link
export default () => run("tv-screens", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  // ── The rules ────────────────────────────────────────────────────────────────────
  const at = iso => new Date(iso);
  ok(!isNight("07:00", "19:00", at("2026-12-14T12:00:00Z")) && isNight("07:00", "19:00", at("2026-12-14T20:00:00Z")) && isNight("07:00", "19:00", at("2026-12-14T06:59:00Z")), "day hours: on in the day, dimmed before and after (London time)");
  ok(!isNight("07:00", "19:00", at("2026-07-14T06:30:00Z")) && isNight("07:00", "19:00", at("2026-07-14T05:30:00Z")), "summer time is London time");
  ok(!isNight("18:00", "02:00", at("2026-12-14T23:00:00Z")) && isNight("18:00", "02:00", at("2026-12-14T12:00:00Z")) && !isNight("08:00", "08:00", at("2026-12-14T03:00:00Z")), "hours past midnight work; same start and end is always on");
  ok(JSON.stringify(pageList('["welcome","money","nope","welcome"]', "yard", true)) === '["welcome"]' && JSON.stringify(pageList('["money"]', "office", true)) === '["money"]' && pageList('["money"]', "office", false).length === 0, "pages: known ones once each; money only on the office screen when ticked");
  ok("error" in screenFields({ name: "", place: "office" }) && "error" in screenFields({ name: "A", place: "loft" }) && "error" in screenFields({ name: "A", place: "yard", pages: [] }) && "error" in screenFields({ name: "A", place: "yard", dayStart: "7am" }) && hm("23:59") === 1439, "the form turns back a missing name, an unknown place, no pages and wrong times");

  // Stage 2: the week and the crew
  const wk = weekFrom(at("2026-12-14T23:30:00Z"));
  ok(wk.length === 7 && wk[0] === "2026-12-14" && wk[6] === "2026-12-20", "the week starts today in London");
  const days = buildWeek([
    { show: "A", what: "Rehearsals", type: "rehearsal_period", venue: null, color: null, pencil: false, from: "2026-12-10", to: "2026-12-19" },
    { show: "B", what: "Get-out", type: "get_out", venue: "X", color: null, pencil: false, from: "2026-12-14", to: "2026-12-14" },
    { show: "C", what: "Tech", type: "technical_rehearsal", venue: null, color: null, pencil: true, from: "2026-12-16", to: "2026-12-17" },
  ], wk);
  ok(days[0].label === "Today" && days[0].lines[0].mark === "out" && days[0].lines[1].dayOf === "day 5 of 10", "today: get-outs before other dates, and a long date says which day it's on");
  ok(days[1].lines.length === 0 && days[2].lines[0].show === "C" && days[2].lines[0].dayOf === "day 1 of 2" && days[3].lines.length === 0, "the rest of the week: a date shows on its first day only");
  const cr = buildCrew([{ job: "J1", group: "p1", name: "Ann", role: "LX", pencil: false }, { job: "J1", group: "p1", name: "Ann", role: "LX", pencil: false }, { job: "J2", group: "p2", name: "Bo", role: null, pencil: true }, { job: "J1", group: "p1", name: "Cy", role: null, pencil: false }], [{ name: "Di", note: null }, { name: "Di", note: null }]);
  ok(cr.people === 3 && cr.jobs[0].label === "J1" && cr.jobs[0].people.length === 2 && cr.off.length === 1, "crew: people counted once, biggest job first, off once each");
  ok(isOffice("office") && isOffice("psg_stoke") && !isOffice("stoke") && JSON.stringify(pageList('["money"]', "psg_stoke", true)) === '["money"]', "PSG London and PSG Stoke are both offices that may show money");

  // Stage 3: builds and the yard
  ok(JSON.stringify(dueState("2026-12-13", "build", wk)) === '{"late":true,"soon":false}' && JSON.stringify(dueState("2026-12-13", "finished", wk)) === '{"late":false,"soon":false}' && dueState("2026-12-18", "scenic", wk).soon && !dueState(null, "build", wk).late, "a build is late past its date unless it's finished; due soon within the week");
  const sorted = sortBuilds([{ number: "B", due: "2026-12-20", late: false }, { number: "C", due: null, late: false }, { number: "A", due: "2026-12-01", late: true }, { number: "D", due: "2026-12-16", late: false }]);
  ok(sorted.map(b => b.number).join("") === "ADBC", "builds: late first, then by due date, undated last");
  ok(storageSites("yard").unit2 === false && storageSites("unit2").yard === false && storageSites("office").yard && storageSites("office").unit2, "the yard screen shows the yard, Unit 2 shows Unit 2, others show both");

  // ── The Hub ─────────────────────────────────────────────────────────────────────
  let id = null;
  try {
    const a = await login(admin.email), m = await login(member.email);
    ok((await m("/api/admin/tv-screens")).status === 403, "only admins see TV screens");
    let r = await a("/api/admin/tv-screens", { method: "POST", body: JSON.stringify({ name: "ZZ Yard screen", place: "yard", pages: ["welcome", "money"], showMoney: true, secondsPerPage: 15 }) });
    const made = await r.json();
    id = made.screen?.id;
    ok(r.status === 201 && /^tv_/.test(made.screen?.token) && made.screen.showMoney === false, "an admin sets up a screen; money is refused away from the office");
    const token = made.screen.token;
    r = await anon(`/api/tv/${token}`);
    const feed = await r.json();
    ok(r.ok && feed.name === "ZZ Yard screen" && feed.secondsPerPage === 15 && JSON.stringify(feed.pages) === '["welcome"]' && !("token" in feed), "the screen's link opens its feed with no login, and only pages that are ready");
    ok((await anon(`/tv/${token}`)).status === 200, "the TV page opens with no login");
    ok((await db.tvScreen.findUnique({ where: { id } })).lastSeenAt != null, "Admin can see when the screen was last on");
    ok((await anon("/api/tv/tv_" + "x".repeat(32))).status === 404 && (await anon("/api/tv/nonsense")).status === 404, "a wrong link opens nothing");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ newLink: true }) });
    const fresh = (await r.json()).screen?.token;
    ok(fresh && fresh !== token && (await anon(`/api/tv/${token}`)).status === 404 && (await anon(`/api/tv/${fresh}`)).ok, "a new link stops the old one at once");
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ active: false }) });
    ok((await anon(`/api/tv/${fresh}`)).status === 404 && (await (await anon(`/tv/${fresh}`)).text()).includes("switched off"), "a switched-off screen shows nothing but a note");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "psg_stoke", showMoney: true, active: true }) });
    ok((await r.json()).screen?.showMoney === true, "a PSG office screen can be allowed money");
    // Stage 2 pages, with a show under NDA and one in the open
    const d0 = new Date(); d0.setUTCHours(0, 0, 0, 0);
    const open = await db.production.create({ data: { type: "Musical", name: "ZZ TV Open Show", announcementStatus: "open", internalStatus: "confirmed", keyDates: { create: [{ type: "load_in", startDate: d0 }] } } });
    const secret = await db.production.create({ data: { type: "Musical", name: "ZZ TV Secret Show", announcementStatus: "nda", venue: "Hidden Venue", keyDates: { create: [{ type: "get_out", startDate: d0 }] } } });
    const crewMan = await db.crew.create({ data: { name: "ZZ TV Crew Person", discipline: "Stage", worksFor: "psg" } });
    await db.productionCrew.create({ data: { crewId: crewMan.id, productionId: secret.id, role: "LX", startDate: d0, endDate: d0 } });
    try {
      await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["today", "crew"] }) });
      const f2 = await (await anon(`/api/tv/${fresh}`)).json();
      const lines = f2.data?.today?.days?.[0]?.lines ?? [];
      const text = JSON.stringify(f2);
      ok(lines.some(l => l.show === "ZZ TV Open Show" && l.mark === "in") && lines.some(l => l.show === "Private show" && l.mark === "out" && l.venue === null), "Today: a get-in shows by name; a show under NDA is a private show with no venue");
      ok(f2.data?.crew?.jobs?.some(j => j.label === "Private show" && j.people.some(p => p.name === "ZZ TV Crew Person" && p.role === "LX")), "Crew: who's out today, by job, with the NDA show's name hidden");
      ok(!text.includes("ZZ TV Secret Show") && !text.includes("Hidden Venue"), "the NDA show's name and venue appear nowhere in the screen's feed");
      // TWS builds: a confirmed build under NDA keeps its name off the wall
      const job = await db.job.create({ data: { number: "ZZ-TV-J1", title: "ZZ TV Secret Show set", jobType: "workshop", forProductionId: secret.id, endDate: new Date(d0.getTime() - 86400e3), stageRows: { create: [{ stage: "confirmation", status: "done" }, { stage: "build", status: "open" }] } } });
      const quote = await db.job.create({ data: { number: "ZZ-TV-J2", title: "ZZ TV Only a quote", jobType: "workshop", stageRows: { create: [{ stage: "quote", status: "open" }] } } });
      try {
        await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["builds", "yard"] }) });
        const f4 = await (await anon(`/api/tv/${fresh}`)).json();
        const b = f4.data?.builds?.builds?.find(x => x.number === "ZZ-TV-J1");
        ok(b && b.title === "Private show build" && b.late && b.open.includes("Build") && !JSON.stringify(f4).includes("ZZ TV Secret Show"), "TWS builds: a late build under way, its NDA show's name hidden");
        ok(!f4.data.builds.builds.some(x => x.number === "ZZ-TV-J2"), "a build that's only a quote isn't on the wall");
        ok(f4.data?.yard?.yard && typeof f4.data.yard.yard.total === "number" && f4.data.yard.days.length === 7, "Yard & storage: spaces in use and the week's moves");
      } finally {
        await db.job.deleteMany({ where: { id: { in: [job.id, quote.id] } } });
      }
      await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["today", "crew"] }) });
      await db.productionCrew.deleteMany({ where: { crewId: crewMan.id } });
      const f3 = await (await anon(`/api/tv/${fresh}`)).json();
      ok(!f3.pages.includes("crew") || f3.data.crew.jobs.length > 0, "a day with no crew jobs on skips the Crew page");
    } finally {
      await db.production.deleteMany({ where: { id: { in: [open.id, secret.id] } } });
      await db.crew.delete({ where: { id: crewMan.id } }).catch(() => null);
    }
    ok((await a(`/api/admin/tv-screens/${id}`, { method: "DELETE" })).ok && !(await db.tvScreen.findUnique({ where: { id } })), "a screen can be deleted");
    id = null;
  } finally {
    if (id) await db.tvScreen.delete({ where: { id } }).catch(() => null);
  }
});
