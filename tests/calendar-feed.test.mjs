import { run } from "./lib.mjs";
import { feedIcs, fold, inWindow, TOKEN_RE } from "../lib/calendarFeedCore.ts";
import { filterEvents, filterAssignments, filterPeople, personShows } from "../lib/calendarFilterCore.ts";

// Calendar feed for Outlook and phones, leave on the calendar, and company / person filters (14 Dec 2026)
export default () => run("calendar-feed", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const now = new Date("2026-12-14T12:00:00Z");

  // ── The calendar file ──
  const ics = feedIcs([
    { id: "kd-1", type: "key_date", title: "ZZ Show — Press Night", production: "ZZ Show", startDate: "2026-12-20T00:00:00.000Z", endDate: null, href: "/productions/1", venue: "ZZ Theatre, Leeds" },
    { id: "kd-2", type: "key_date", title: "ZZ Show — Rehearsals", production: "ZZ Show", startDate: "2026-12-01", endDate: "2026-12-05", notes: "Room 1; bring scripts", href: "/productions/1" },
    { id: "old", type: "task", title: "Long ago", production: null, startDate: "2025-01-01", endDate: null, href: "/tasks" },
  ], { origin: "https://hub.example.test", name: "ZZ Person", now });
  ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n") && ics.includes("X-WR-CALNAME:PSG Hub · ZZ Person"), "a calendar file with its name");
  ok(ics.includes("DTSTART;VALUE=DATE:20261220") && ics.includes("DTEND;VALUE=DATE:20261221"), "one-day entries end the next day (all-day)");
  ok(ics.includes("DTSTART;VALUE=DATE:20261201") && ics.includes("DTEND;VALUE=DATE:20261206"), "several days run to the day after the last");
  ok(ics.includes("Room 1\\; bring scripts") && ics.includes("LOCATION:ZZ Theatre\\, Leeds") && ics.includes("URL:https://hub.example.test/productions/1"), "text escaped; venue and a link back to the Hub");
  ok(!ics.includes("Long ago") && inWindow([{ startDate: "2028-12-01", endDate: null }], now).length === 0, "only the last 60 days and the next 18 months");
  ok(ics.split("\r\n").every(l => new TextEncoder().encode(l).length <= 75) && fold("x".repeat(200)).split("\r\n ").join("") === "x".repeat(200), "long lines fold and unfold to the same text");

  // ── The filters ──
  const prods = [{ id: 1, entityId: 10, teamIds: [5] }, { id: 2, entityId: 20, teamIds: [] }];
  const asg = [{ userId: 6, production: { id: 2 } }];
  const evs = [{ id: "a", productionId: 1 }, { id: "b", productionId: 2 }, { id: "c", productionId: null, personId: 5 }, { id: "d", productionId: null }, { id: "e", productionId: 1, personId: 6 }];
  ok(filterEvents(evs, { companyId: null, personId: null }, prods, asg).length === 5, "no filter, everything");
  ok(filterEvents(evs, { companyId: 10, personId: null }, prods, asg).map(e => e.id).join() === "a,e", "a company keeps its shows' entries");
  ok(filterEvents(evs, { companyId: null, personId: 5 }, prods, asg).map(e => e.id).join() === "a,c", "a person: shows they're on, and their own leave and tasks");
  ok(filterEvents(evs, { companyId: null, personId: 6 }, prods, asg).map(e => e.id).join() === "b,e" && [...personShows(6, prods, asg)].join() === "2", "a show assignment counts; someone else's task on that show doesn't hide theirs");
  ok(filterAssignments(asg, { companyId: 10, personId: null }, prods).length === 0 && filterAssignments(asg, { companyId: null, personId: 6 }, prods).length === 1, "show assignments follow the filters too");
  ok(filterPeople([{ team: [{ user: { id: 2, name: "Zed" } }] }], [{ user: { id: 1, name: "Amy" } }], [{ personId: 3, personName: "Bo" }]).map(p => p.name).join() === "Amy,Bo,Zed", "people to pick, A to Z");

  // ── The Hub ──
  const made = { leave: [] };
  try {
    const m = await login(member.email), a = await login(admin.email), f = await login(freelancer.email);
    const day = d => new Date(`${d}T00:00:00.000Z`);
    made.leave.push((await db.leaveRequest.create({ data: { userId: member.id, kind: "sickness", startDate: day("2026-12-21"), endDate: day("2026-12-22"), days: 2, status: "approved" } })).id);
    made.leave.push((await db.leaveRequest.create({ data: { userId: member.id, kind: "holiday", startDate: day("2026-12-28"), endDate: day("2026-12-29"), days: 2, status: "pending" } })).id);
    const cal = async fn => (await (await fn("/api/calendar")).json());
    const mine = (await cal(m)).filter(e => e.type === "leave" && made.leave.includes(Number(e.id.slice(6))));
    ok(mine.length === 2 && mine.some(e => e.title === "You — Sickness") && mine.some(e => e.title.includes("waiting for approval")), "your own leave shows, with its kind, waiting or not");
    const adminSees = (await cal(a)).filter(e => e.type === "leave" && made.leave.includes(Number(e.id.slice(6))));
    ok(adminSees.length === 1 && adminSees[0].title.endsWith("Sickness"), "an admin sees approved leave and its kind, not someone's pending request");
    ok(!(await cal(f)).some(e => e.type === "leave"), "freelancers don't see anyone's leave");

    ok((await anon("/api/calendar/feed-link")).status !== 200, "the link maker needs signing in");
    ok((await (await m("/api/calendar/feed-link")).json()).on === false, "no link to start with");
    const j = await (await m("/api/calendar/feed-link", { method: "POST" })).json();
    const token = String(j.url ?? "").split("/").pop();
    ok(TOKEN_RE.test(token) && (await (await m("/api/calendar/feed-link")).json()).on === true, "Make my link gives a private link");
    ok(!(await db.setting.findMany({ where: { key: { startsWith: "calendarFeed." } } })).some(s => s.key.includes(token) || s.value === token), "only a hash of the link is kept");
    let r = await anon(`/api/calendar-feed/${token}`);
    const body = await r.text();
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/calendar") && body.includes("You — Sickness"), "the feed opens without signing in and shows their calendar");
    ok((await anon(`/api/calendar-feed/${token}.ics`)).status === 200, "…with or without .ics on the end");
    ok((await anon(`/api/calendar-feed/${"0".repeat(64)}`)).status === 404 && (await anon("/api/calendar-feed/nonsense")).status === 404, "a wrong link gets nothing");
    const j2 = await (await m("/api/calendar/feed-link", { method: "POST" })).json();
    const token2 = String(j2.url ?? "").split("/").pop();
    ok(token2 !== token && (await anon(`/api/calendar-feed/${token}`)).status === 404 && (await anon(`/api/calendar-feed/${token2}`)).status === 200, "a new link stops the old one");
    await db.user.update({ where: { id: member.id }, data: { deactivatedAt: new Date() } });
    ok((await anon(`/api/calendar-feed/${token2}`)).status === 404, "a deactivated person's feed stops");
    await db.user.update({ where: { id: member.id }, data: { deactivatedAt: null } });
    ok((await (await m("/api/calendar/feed-link", { method: "DELETE" })).json()).on === false && (await anon(`/api/calendar-feed/${token2}`)).status === 404, "Turn off stops it");
    r = await a("/calendar?company=1&person=1");
    ok(r.status === 200 && (await r.text()).includes("Add to Outlook or phone"), "the calendar opens with filters and the Outlook button");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    await db.user.update({ where: { id: member.id }, data: { deactivatedAt: null } }).catch(() => {});
    await db.leaveRequest.deleteMany({ where: { id: { in: made.leave } } }).catch(() => {});
    await db.setting.deleteMany({ where: { key: { in: [`calendarFeed.user.${member.id}`] } } }).catch(() => {});
    await db.setting.deleteMany({ where: { key: { startsWith: "calendarFeed.token." }, value: String(member.id) } }).catch(() => {});
  }
});
