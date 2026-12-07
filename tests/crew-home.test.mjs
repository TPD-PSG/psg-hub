import { run } from "./lib.mjs";
import { crewToDo, planSpan, upcoming, workingOn } from "../lib/crewHomeCore.ts";
import { spaceCrewHref } from "../lib/crewAppCore.ts";

// Crewing in the Rentals & Crew space (7 Dec 2026): the crewing home on the space's Crew page. Places
// to fill (days still to come), told but no answer, info packs to send (confirmed, job within two
// weeks), who's working this week; the space's Crewing menu; Crew › Crew home in the main Hub.
// Own test data (example.test), removed at the end.
export default () => run("crew-home", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , , admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  const cell = { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
  const plan = (id, dates, picks, status = "confirmed") => ({
    id, name: `Job ${id}`, status, picks,
    content: JSON.stringify({ days: dates.map((d, i) => ({ id: `d${i}`, date: d, label: "" })), roles: [{ id: "r", role: "LX", type: "crew", kit: null }], cells: Object.fromEntries(dates.map((_, i) => [`r:d${i}`, cell])) }),
  });
  const k = (id, name, status, days, extra = {}) => ({ id, name, roleId: "r", status, dayIds: JSON.stringify(days), toldAt: null, answer: null, ...extra });
  const today = "2099-05-10";
  ok(planSpan(plan(1, ["2099-05-12", "2099-05-11"], []).content).first === "2099-05-11" && planSpan(plan(1, [null], []).content).first === null, "a booking's first day");
  ok(!upcoming(plan(1, ["2099-05-01"], []), today) && upcoming(plan(1, ["2099-05-09", "2099-05-10"], []), today) && !upcoming(plan(1, ["2099-05-20"], [], "cancelled"), today), "past and cancelled bookings drop off");
  const t = crewToDo([
    plan(1, ["2099-05-12", "2099-05-13"], [k(11, "Ann", "confirmed", ["d0", "d1"]), k(12, "Bob", "pencil", ["d0"], { toldAt: "2099-05-01T10:00:00Z" })]),
    plan(2, ["2099-05-09", "2099-05-10"], [k(21, "Cat", "sheet_sent", ["d0", "d1"]), k(22, "Dan", "sheet_sent", ["d0", "d1"])]),
    plan(3, ["2099-06-30"], [k(31, "Eve", "confirmed", ["d0"], { toldAt: "2099-05-01T10:00:00Z", answer: "accepted" })]),
    plan(4, ["2099-04-01"], [k(41, "Fay", "pencil", ["d0"], { toldAt: "2099-03-01T10:00:00Z" })]),
  ], today);
  ok(t.open.map(o => `${o.planId}:${o.open}`).join() === "1:1,3:1", "places to fill on days still to come (job 2's past day doesn't count)");
  ok(t.waiting.length === 1 && t.waiting[0].name === "Bob", "told and no answer yet (not someone who accepted, not a past job)");
  ok(t.packs.length === 1 && t.packs[0].planId === 1 && t.packs[0].people.join() === "Ann", "info packs to send: confirmed on a job within two weeks (not one in June)");
  const people = [
    { key: "c1", id: 1, kind: "crew", name: "Ann", type: "crew", discipline: "LX", entries: [{ kind: "booking", label: "Job 1", status: "confirmed", group: "cp1", days: ["2099-05-12"] }, { kind: "booking", label: "Quote job", status: "quote", group: "cp9", days: ["2099-05-12"] }] },
    { key: "c2", id: 2, kind: "crew", name: "Bob", type: "freelancer", discipline: "LX", entries: [{ kind: "work", label: "Show", group: "p1", days: ["2099-05-12"] }] },
  ];
  const w = workingOn(people, ["2099-05-10", "2099-05-11", "2099-05-12"]);
  ok(w.length === 1 && w[0].name === "Ann" && w[0].jobs.length === 1 && w[0].jobs[0].label === "Job 1", "working this week: crew bookings pencilled onwards");

  const sb = "/spaces/rc";
  ok(spaceCrewHref(sb, "/crew/bookings/5") === "/spaces/rc/crew/bookings/5" && spaceCrewHref(sb, "/crew/12#rates") === "/spaces/rc/crew/people/12#rates" && spaceCrewHref(sb, "/crew?signups=1") === "/spaces/rc/crew/people?signups=1", "crewing links inside the space: bookings, people, sign-ups");
  ok(spaceCrewHref(sb, "/crew/rates") === "/spaces/rc/crew/pay-rates" && spaceCrewHref(sb, "/crew-expenses?add=3") === "/spaces/rc/crew/expenses?add=3" && spaceCrewHref(sb, "/productions/4") === "/productions/4" && spaceCrewHref(null, "/crew/5") === "/crew/5", "pay rates and expenses; other links and the main Hub unchanged");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const made = { plans: [], crew: [], entity: null };
  try {
    const a = await login(admin.email), f = await login(free.email);
    made.entity = await db.entity.create({ data: { name: "ZZ Crew home co", shortName: "ZCH", slug: `zz-crewhome-${Date.now().toString(36)}`, hasSpace: true, spaceKind: "rentals" } });
    const slug = made.entity.slug;
    const now = new Date(), iso = n => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const c = await db.crew.create({ data: { name: "ZZ Home Ann", discipline: "LX", worksFor: "psg", workerType: "freelancer", email: "home-ann@example.test" } });
    made.crew.push(c.id);
    const content = { days: [{ id: "h1", date: iso(2), label: "In" }], roles: [{ id: "hr", role: "LX", type: "freelancer", kit: null }], cells: { "hr:h1": cell } };
    const p = await db.crewPlan.create({ data: { name: "ZZ Home job", status: "confirmed", content: JSON.stringify(content) } });
    made.plans.push(p.id);
    await db.crewPlanPick.create({ data: { planId: p.id, roleId: "hr", crewId: c.id, dayIds: JSON.stringify(["h1"]), status: "confirmed", toldAt: new Date(), token: `zzhome${Date.now()}abcdefghijklmn` } });

    ok((await f(`/api/spaces/${slug}/rentals/crew/home`)).status >= 400, "freelancers can't see the crewing home");
    const d = await json(await a(`/api/spaces/${slug}/rentals/crew/home`));
    ok(d.open?.some(o => o.planId === p.id && o.open === 1), "the booking's open place");
    ok(d.waiting?.some(x => x.name === "ZZ Home Ann") && d.packs?.some(x => x.planId === p.id && x.people.includes("ZZ Home Ann")), "no answer yet, and an info pack to send");
    ok(d.working?.some(x => x.name === "ZZ Home Ann" && x.jobs[0].label === "ZZ Home job"), "working this week");
    ok(typeof d.signups === "number" && typeof d.expenses === "number" && d.week?.length === 7, "sign-ups, expenses and the week");
    const page = await a(`/spaces/${slug}/crew`);
    const html = await page.text();
    ok(page.status === 200 && html.includes("CREWING") && html.includes(`/spaces/${slug}/crew/bookings`) && html.includes("Pay rates and IR35"), "the space has a Crewing menu, pointing inside the space");
    for (const sub of ["/bookings", `/bookings/${p.id}`, "/bookings/grid", "/people", `/people/${c.id}`, "/people?signups=1", "/pay-rates", "/expenses"]) {
      const x = await a(`/spaces/${slug}/crew${sub}`);
      ok(x.status === 200 && (await x.text()).includes("CREWING"), `crewing page ${sub} opens inside the space`);
    }
    const fx = await f(`/spaces/${slug}/crew/bookings`);
    ok([302, 303, 307, 308].includes(fx.status) && (fx.headers.get("location") ?? "").endsWith("/my-work"), "freelancers are sent to My work, not the crewing pages");
    const html2 = await (await a(`/spaces/${slug}/crew/bookings`)).text();
    ok(html2.includes(`/spaces/${slug}/crew/bookings/${p.id}`) && !html2.includes(`href="/crew/bookings/${p.id}"`), "a booking's link stays inside the space");
    const r = await a("/crew/home");
    ok([302, 303, 307, 308].includes(r.status) && /\/spaces\/[a-z0-9-]+\/crew$|\/crew\/bookings$/.test(r.headers.get("location") ?? ""), "Crew › Crew home goes to the crewing home");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Home job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
  }
});
