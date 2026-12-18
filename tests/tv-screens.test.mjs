import { run } from "./lib.mjs";
import { isNight, pageList, screenFields, hm, buildWeek, buildCrew, weekFrom, isOffice, sortBuilds, dueState, storageSites, announceUntil, announcementOn, daysSince, checkDue, wallNote } from "../lib/tvScreenCore.ts";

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
  ok(days[0].label === "Today" && days[0].lines[0].mark === "out" && days[0].lines[1].items[0].dayOf === "day 5 of 10", "today: get-outs before other dates, and a long date says which day it's on");
  ok(days[1].lines.length === 0 && days[2].lines[0].show === "C" && days[2].lines[0].items[0].dayOf === "day 1 of 2" && days[3].lines.length === 0, "the rest of the week: a date shows on its first day only");
  // One box per show a day, with its performances and times (18 Dec 2026)
  const pd = buildWeek([
    { show: "D", what: "Playing", type: "performance", venue: "Theatre", color: null, pencil: false, from: "2026-12-01", to: "2027-01-30" },
    { show: "D", what: "Press night", type: "press_night", venue: "Theatre", color: null, pencil: false, from: "2026-12-14", to: "2026-12-14" },
    { show: "D", what: "Performances", type: "perf", venue: "Theatre", color: null, pencil: false, from: "2026-12-14", to: "2026-12-14", perf: "Matinee 14:30 · Evening 19:30" },
    { show: "D", what: "Performances", type: "perf", venue: "Theatre", color: null, pencil: false, from: "2026-12-15", to: "2026-12-15", perf: "Evening 19:30" },
  ], wk);
  ok(pd[0].lines.length === 1 && pd[0].lines[0].perf === "Matinee 14:30 · Evening 19:30" && pd[0].lines[0].items.map(i => i.what).join() === "Press night", "a show's day is one box: its dates plus its performances with times (the long run's day count drops out)");
  ok(pd[1].lines.length === 1 && pd[1].lines[0].perf === "Evening 19:30" && pd[1].lines[0].items.length === 0, "…and a plain show day later in the week shows just its performance times");
  const cr = buildCrew([{ job: "J1", group: "p1", name: "Ann", role: "LX", pencil: false }, { job: "J1", group: "p1", name: "Ann", role: "LX", pencil: false }, { job: "J2", group: "p2", name: "Bo", role: null, pencil: true }, { job: "J1", group: "p1", name: "Cy", role: null, pencil: false }], [{ name: "Di", note: null }, { name: "Di", note: null }]);
  ok(cr.people === 3 && cr.jobs[0].label === "J1" && cr.jobs[0].people.length === 2 && cr.off.length === 1, "crew: people counted once, biggest job first, off once each");
  ok(isOffice("office") && isOffice("psg_stoke") && !isOffice("stoke") && JSON.stringify(pageList('["money"]', "psg_stoke", true)) === '["money"]', "PSG London and PSG Stoke are both offices that may show money");

  // Stage 3: builds and the yard
  ok(JSON.stringify(dueState("2026-12-13", "build", wk)) === '{"late":true,"soon":false}' && JSON.stringify(dueState("2026-12-13", "finished", wk)) === '{"late":false,"soon":false}' && dueState("2026-12-18", "scenic", wk).soon && !dueState(null, "build", wk).late, "a build is late past its date unless it's finished; due soon within the week");
  const sorted = sortBuilds([{ number: "B", due: "2026-12-20", late: false }, { number: "C", due: null, late: false }, { number: "A", due: "2026-12-01", late: true }, { number: "D", due: "2026-12-16", late: false }]);
  ok(sorted.map(b => b.number).join("") === "ADBC", "builds: late first, then by due date, undated last");
  ok(storageSites("yard").unit2 === false && storageSites("unit2").yard === false && storageSites("office").yard && storageSites("office").unit2, "the yard screen shows the yard, Unit 2 shows Unit 2, others show both");

  // Stage 4: announcements, H&S, What's new
  const winter = at("2026-12-14T10:00:00Z"), summer = at("2026-07-14T10:00:00Z");
  ok(announceUntil("today", winter).toISOString() === "2026-12-14T23:59:00.000Z" && announceUntil("today", summer).toISOString() === "2026-07-14T22:59:00.000Z" && announceUntil("week", winter).toISOString().startsWith("2026-12-20") && announceUntil("removed", winter) === null && announceUntil("nonsense", winter) === undefined, "announcements come down at the end of the London day asked for, or never");
  ok(announcementOn({ announcement: "Hi", announcementUntil: null }, winter) && !announcementOn({ announcement: "Hi", announcementUntil: at("2026-12-14T09:00:00Z") }, winter) && !announcementOn({ announcement: "  ", announcementUntil: null }, winter), "an announcement is up until its time, and a blank one never is");
  ok(daysSince(at("2026-12-11T23:30:00Z"), winter) === 3 && daysSince(null, winter) === null, "days since the last accident, London days");
  ok(checkDue(at("2026-01-01T00:00:00Z"), [{ doneAt: at("2026-11-01T00:00:00Z"), nextDue: at("2026-12-01T00:00:00Z") }, { doneAt: at("2026-10-01T00:00:00Z"), nextDue: at("2026-11-01T00:00:00Z") }]).toISOString().startsWith("2026-12-01"), "a check is next due from its latest record");
  ok(wallNote({ published: true, access: "everyone" }) && wallNote({ published: true, access: "staff" }) && !wallNote({ published: true, access: "admin" }) && !wallNote({ published: true, access: "module:finance" }) && !wallNote({ published: false, access: "everyone" }), "only notes for everyone or all staff reach a wall");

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
    // Stage 4: the people who look after a screen, its announcement, and the H&S, What's new and Needs you pages
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ managerIds: [member.id], pages: ["hs", "whatsnew", "needs"] }) });
    let mine = await (await m("/api/tv-screens")).json();
    ok(mine.screens?.some(x => x.id === id && x.token === null), "someone named on a screen sees it in My TV screens, without its secret link");
    const cl = await login(users[1].email);
    ok((await cl(`/api/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ announcement: "x", for: "today" }) })).status === 403, "a client login can't touch a screen");
    ok((await m(`/api/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ announcement: "x".repeat(400), for: "today" }) })).status === 400, "an announcement too long to read across a room is turned back");
    r = await m(`/api/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ announcement: "ZZ Fire drill at 2pm", for: "today", place: "yard", showMoney: true }) });
    const after = (await r.json()).screen;
    ok(r.ok && after?.announcementOn && after.pages[0] === "announcements" && after.place === "psg_stoke", "they put up an announcement (its page added first); where the screen is stays an admin's");
    let f5 = await (await anon(`/api/tv/${fresh}`)).json();
    ok(f5.pages[0] === "announcements" && f5.data.announcement?.text === "ZZ Fire drill at 2pm" && f5.data.announcement.by, "the screen shows the announcement and who put it up");
    await m(`/api/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ clear: true }) });
    f5 = await (await anon(`/api/tv/${fresh}`)).json();
    ok(!f5.pages.includes("announcements") && f5.data.announcement === null, "taken down, the Announcements page is skipped");
    // H&S, What's new and Needs you, with things that must never reach a wall
    const soon5 = new Date(Date.now() + 5 * 86400e3);
    const inc = await db.incident.create({ data: { number: 90000 + Math.floor(Math.random() * 9999), year: 2099, kind: "accident", occurredAt: new Date(Date.now() - 2 * 86400e3), description: "ZZ TV secret description", injuredName: "ZZ TV Injured Person", reporterName: "ZZ TV Reporter", location: "Workshop floor" } });
    const comp = await db.complianceItem.create({ data: { category: "insurance", name: "ZZ TV Public liability", cover: "£10m ZZ cover", expiresAt: soon5 } });
    const notes = await Promise.all([
      db.releaseNote.create({ data: { key: `zz-tv-${Date.now()}-a`, title: "ZZ TV note for all", summary: "For everyone", area: "hub", access: "everyone", shippedAt: new Date(Date.now() - 60e3) } }),
      db.releaseNote.create({ data: { key: `zz-tv-${Date.now()}-b`, title: "ZZ TV admin-only note", summary: "Admins", area: "admin", access: "admin", shippedAt: new Date(Date.now() - 60e3) } }),
    ]);
    try {
      const f6 = await (await anon(`/api/tv/${fresh}`)).json();
      const t6 = JSON.stringify(f6);
      ok(f6.data.hs && f6.data.hs.daysSinceAccident <= 2 && f6.data.hs.open.some(o => o.kind === "Accident" && o.where === "Workshop floor"), "H&S: days since the last accident and open incidents, by kind and place");
      ok(!t6.includes("ZZ TV Injured Person") && !t6.includes("ZZ TV secret description") && !t6.includes("ZZ TV Reporter"), "…never who was hurt, what happened or who reported it");
      ok(f6.data.needs.some(n => n.text.startsWith("ZZ TV Public liability") && /Runs out/.test(n.sub)) && !t6.includes("£10m ZZ cover"), "Needs you: an insurance running out, without its cover amount");
      ok(f6.data.whatsnew.some(n => n.title === "ZZ TV note for all") && !t6.includes("ZZ TV admin-only note"), "What's new: notes for everyone, never admin-only ones");
    } finally {
      await db.incident.delete({ where: { id: inc.id } }).catch(() => null);
      await db.complianceItem.delete({ where: { id: comp.id } }).catch(() => null);
      await db.releaseNote.deleteMany({ where: { id: { in: notes.map(n => n.id) } } });
    }
    ok(typeof (await (await anon(`/api/tv/${fresh}`)).json()).version === "string", "the feed says which Hub version sent it, so a screen reloads itself after an update");
    // Seasonal effects per screen (14 Dec 2026): all the time, now and then (default), or off
    let f8 = await (await anon(`/api/tv/${fresh}`)).json();
    ok(f8.seasonal === "limited" && "seasonMode" in f8, "a screen has seasonal effects now and then unless it's set otherwise, with the Hub's season in its feed");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ seasonal: "off" }) });
    f8 = await (await anon(`/api/tv/${fresh}`)).json();
    ok(r.ok && f8.seasonal === "off", "an admin can turn a screen's seasonal effects off");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ seasonal: "sometimes" }) });
    ok(r.status === 400, "…and only to all the time, now and then or off");
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ seasonal: "always" }) });

    // Apps page (14 Dec 2026): PSG office screens only, numbers only, income only with money ticked
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "psg_stoke", showMoney: false, pages: ["apps", "welcome"] }) });
    let f9 = await (await anon(`/api/tv/${fresh}`)).json();
    const appKeys = ["building", "colour", "connected", "errors24h", "income", "key", "name", "newThisMonth", "paying", "trial", "up", "waiting"];
    ok(f9.pages[0] === "apps" && f9.data.apps?.apps.length >= 4 && f9.data.apps.apps.every(x => JSON.stringify(Object.keys(x).sort()) === JSON.stringify(appKeys)), "Apps: an office screen shows each app with numbers only (no names or inbox titles)");
    ok(f9.data.apps.recurring === null && f9.data.apps.apps.every(x => x.income === null), "…and no app income unless money is ticked");
    // Admin › TV screens reads the ticks back (15 Dec 2026: they used to vanish on an office screen)
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["welcome", "money", "apps"], showMoney: true }) });
    let back = (await r.json()).screen;
    const listed = (await (await a("/api/admin/tv-screens")).json()).screens?.find(x => x.id === id);
    ok(back.pages.includes("money") && back.pages.includes("apps") && listed?.pages.includes("money") && listed?.pages.includes("apps"), "Money and Apps stay ticked once saved on an office screen");
    r = await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ showMoney: false }) });
    back = (await r.json()).screen;
    ok(back.pages.includes("money") && back.showMoney === false && !(await (await anon(`/api/tv/${fresh}`)).json()).pages.includes("money"), "…Money stays ticked but doesn't show while money isn't allowed");
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["apps", "welcome"] }) });
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "stoke" }) });
    f9 = await (await anon(`/api/tv/${fresh}`)).json();
    ok(!f9.pages.includes("apps") && f9.data.apps === null, "…and never on a screen away from the PSG offices");
    await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "office", pages: ["welcome"] }) });
    r = await m(`/api/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["apps", "money", "welcome"] }) });
    f9 = await (await anon(`/api/tv/${fresh}`)).json();
    ok(r.ok && !f9.pages.includes("apps") && !f9.pages.includes("money"), "someone who only looks after a screen can't add the Apps or Money pages");

    // Stage 5: Money, only on a PSG office screen with money ticked
    const inv = await db.companyInvoice.create({ data: { type: "sales", kind: "invoice", status: "sent", description: "ZZ TV invoice", party: "ZZ TV Late Payer Ltd", netAmount: 1000, vatAmount: 200, issueDate: new Date(Date.now() - 70 * 86400e3), dueDate: new Date(Date.now() - 40 * 86400e3) } });
    try {
      await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "office", showMoney: true, pages: ["money"] }) });
      let f7 = await (await anon(`/api/tv/${fresh}`)).json();
      ok(JSON.stringify(Object.keys(f7.data.money ?? {}).sort()) === JSON.stringify(["billsWaiting", "late", "overBudget", "overdue", "overdueCount", "owed", "paidThisMonth"]), "Money shows only these figures: never a bank balance or cash position");
      ok(f7.pages[0] === "money" && f7.data.money?.overdue >= 1200 && f7.data.money.late.some(l => l.party === "ZZ TV Late Payer Ltd" && l.amount === 1200 && l.days >= 40), "Money: the office screen shows what's owed and the clients most overdue");
      await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ showMoney: false }) });
      f7 = await (await anon(`/api/tv/${fresh}`)).json();
      ok(!f7.pages.includes("money") && f7.data.money === null && !JSON.stringify(f7).includes("ZZ TV Late Payer"), "untick money and none of it reaches the screen");
      await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "yard", showMoney: true }) });
      f7 = await (await anon(`/api/tv/${fresh}`)).json();
      ok(f7.data.money === null && !JSON.stringify(f7).includes("ZZ TV Late Payer"), "…and never on a screen away from the offices");
      r = await m(`/api/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ pages: ["money", "welcome"] }) });
      await a(`/api/admin/tv-screens/${id}`, { method: "PATCH", body: JSON.stringify({ place: "office" }) });
      f7 = await (await anon(`/api/tv/${fresh}`)).json();
      ok(f7.data.money === null, "someone who only looks after a screen can't switch money on");
    } finally {
      await db.companyInvoice.delete({ where: { id: inv.id } }).catch(() => null);
    }
    ok((await a(`/api/admin/tv-screens/${id}`, { method: "DELETE" })).ok && !(await db.tvScreen.findUnique({ where: { id } })), "a screen can be deleted");
    id = null;
  } finally {
    if (id) await db.tvScreen.delete({ where: { id } }).catch(() => null);
  }
});
