import { run } from "./lib.mjs";
import { toolsFor, dayRange, optInt, addSource } from "../lib/askDataCore.ts";

// Ask across live data (Dec 2026): Ask answers from live budgets, schedules and bookings through
// read-only look-ups that run as the person asking. These checks call the look-ups directly
// (/api/knowledge-docs/look-up), which is exactly what Ask sees; Claude itself isn't called.
export default () => run("ask-live-data", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const set = (...a) => new Set(a);
  ok(toolsFor({ role: "admin", hidden: set() }).join() === "find_shows,schedule,budgets,who_is_booked", "admins get every look-up");
  ok(toolsFor({ role: "freelancer", hidden: set("budget", "crew") }).join() === "find_shows,schedule", "freelancers get shows and schedules, never budgets or bookings");
  ok(toolsFor({ role: "member", hidden: set("budget") }).join() === "find_shows,schedule,who_is_booked", "staff with the Budget tab hidden don't get budgets");
  ok(toolsFor({ role: "client", hidden: set() }).length === 0, "clients get nothing");
  ok(toolsFor({ role: "member", hidden: set(), shows: false }).join() === "who_is_booked", "staff without Productions get no show look-ups (round 4)");
  ok(toolsFor({ role: "freelancer", hidden: set(), shows: false }).length === 0, "…and nor do freelancers without it");
  let r = dayRange({}, "2026-12-05");
  ok(r.from === "2026-12-05" && r.to === "2026-12-18", "dates default to the next two weeks");
  r = dayRange({ from: "2026-12-10", to: "2026-12-01" }, "2026-12-05");
  ok(r.from === "2026-12-10" && r.to === "2026-12-10", "an end before the start becomes the start");
  r = dayRange({ from: "2026-01-01", to: "2027-12-31" }, "2026-12-05", 14, 92);
  ok(r.to === "2026-04-02", "a range is capped (92 days for bookings)");
  ok(dayRange({ from: "tomorrow" }, "2026-12-05").from === "2026-12-05" && optInt("12") === 12 && optInt(-3) === null && optInt("x") === null, "bad dates and ids are ignored");
  const src = []; addSource(src, { label: "a", href: "/x" }); addSource(src, { label: "a", href: "/x" });
  ok(src.length === 1, "a source is listed once");

  // ── Through the API ────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  const look = (who, name, input = {}) => who("/api/knowledge-docs/look-up", { method: "POST", body: JSON.stringify({ name, input }) });
  const data = async res => (await res.json()).data;
  const ids = [];
  try {
    const mine = await db.production.create({ data: { name: "ALD Mine Show", type: "tour", venue: "Leeds Grand", startDate: new Date("2027-03-01"), endDate: new Date("2027-03-20"), status: "running" } });
    const other = await db.production.create({ data: { name: "ALD Other Show", type: "tour", startDate: new Date("2027-03-05"), endDate: new Date("2027-03-25") } });
    ids.push(mine.id, other.id);
    await db.productionTeam.createMany({ data: [{ productionId: mine.id, userId: member.id }, { productionId: mine.id, userId: free.id }] });
    const light = await db.budgetLine.create({ data: { productionId: mine.id, department: "Lighting", description: "Hire", budgeted: 1000 } });
    await db.expense.create({ data: { budgetLineId: light.id, description: "Movers", supplier: "White Light", committed: 1200, spent: 1440 } });
    await db.budgetLine.create({ data: { productionId: mine.id, department: "Set", description: "Build", budgeted: 5000 } });
    await db.budgetLine.create({ data: { productionId: other.id, department: "Sound", description: "Secret line", budgeted: 777 } });
    await db.productionKeyDate.create({ data: { productionId: mine.id, type: "fit_up", startDate: new Date("2027-02-26"), endDate: new Date("2027-02-28") } });
    await db.productionKeyDate.create({ data: { productionId: mine.id, type: "press_night", startDate: new Date("2027-06-01") } });
    await db.event.create({ data: { productionId: mine.id, title: "Tech", type: "rehearsal", startAt: new Date("2027-02-28T10:00:00Z"), endAt: new Date("2027-02-28T22:00:00Z"), location: "Stage" } });
    await db.event.create({ data: { productionId: other.id, title: "Other secret call", type: "rehearsal", startAt: new Date("2027-02-28T10:00:00Z"), endAt: new Date("2027-02-28T12:00:00Z") } });
    await db.staffAssignment.create({ data: { productionId: mine.id, userId: member.id, startDate: new Date("2027-02-26"), endDate: new Date("2027-03-02"), activityType: "fit-up" } });

    // The member has the Ask module (Admin → Users), but not all productions
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "ask"], allProductions: false }) } });
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);

    ok((await look(c, "find_shows")).status === 403 && (await c("/api/knowledge-docs/ask", { method: "POST", body: JSON.stringify({ question: "x" }) })).status === 403, "clients can't use Ask or its look-ups");
    ok((await m("/api/knowledge-docs/ask", { method: "POST", body: JSON.stringify({ question: "  " }) })).status === 400, "an empty question is refused before anything is sent");
    ok((await look(a, "drop_tables")).status === 403, "only the four look-ups exist");

    // Shows: the same rule as the productions list
    let d = await data(await look(m, "find_shows", { query: "ALD" }));
    ok(d.length === 1 && d[0].id === mine.id && d[0].venue === "Leeds Grand", "staff without all productions see only their own shows");
    d = await data(await look(a, "find_shows", { query: "ALD" }));
    ok(d.length === 2, "admins see every show");
    d = await data(await look(f, "find_shows", { query: "ALD" }));
    ok(d.length === 1 && d[0].id === mine.id, "freelancers see only the shows they're on");

    // Budgets
    let res = await look(m, "budgets", { production_id: mine.id });
    let j = await res.json();
    ok(res.status === 200 && j.data.totals.allocation === 6000 && j.data.totals.net_cost === 1200 && j.data.totals.variance === 4800, "a show's budget comes back with its live totals");
    const lightRow = j.data.departments.find(x => x.name === "Lighting").lines[0];
    ok(lightRow.net_cost === 1200 && lightRow.variance === -200 && lightRow.spend_items[0].supplier === "White Light", "with each line and spend item");
    ok(j.data.warnings.some(w => w.what === "Lighting: Hire" && w.state === "over"), "and what's over");
    ok(j.sources[0].href === `/productions/${mine.id}?section=budget`, "with a link to the budget it came from");
    j = await (await look(m, "budgets", { production_id: other.id })).json();
    ok(j.data.error && !JSON.stringify(j).includes("Secret line"), "a show they're not on is refused, and nothing from it comes back");
    d = await data(await look(m, "budgets"));
    ok(d.some(x => x.id === mine.id && x.lines_over === 1) && !d.some(x => x.id === other.id), "the all-shows view covers only their shows, with lines over counted");
    d = await data(await look(a, "budgets"));
    ok(d.some(x => x.id === other.id), "admins see every show's budget");
    res = await look(f, "budgets", { production_id: mine.id });
    ok(res.status === 403 && !(await res.text()).includes("Movers"), "freelancers can't see budgets through Ask, even on their own show");

    // Schedules
    d = await data(await look(m, "schedule", { from: "2027-02-25", to: "2027-03-03" }));
    const whats = d.items.map(i => `${i.show}|${i.what}`);
    ok(whats.includes("ALD Mine Show|Fit-up") && whats.some(w => w.startsWith("ALD Mine Show|Tech")) && whats.includes("ALD Mine Show|The show's dates (running)"), "the schedule lists key dates in words, events and the show's dates");
    ok(!whats.some(w => w.includes("Press night")) && !whats.some(w => w.includes("Other")), "only inside the dates asked for, and only their shows");
    ok(d.items[0].date <= d.items[d.items.length - 1].date, "in date order");
    j = await (await look(f, "schedule", { production_id: other.id })).json();
    ok(j.data.error, "a freelancer can't look at another show's schedule");
    d = await data(await look(f, "schedule", { production_id: mine.id, from: "2027-02-25", to: "2027-03-03" }));
    ok(d.items.length >= 3, "but can see their own show's");

    // Who's booked
    ok((await look(f, "who_is_booked")).status === 403, "freelancers can't see who's booked");
    d = await data(await look(a, "who_is_booked", { from: "2027-02-25", to: "2027-03-03", name: member.email.split("@")[0] }));
    ok(d.staff.length === 1 && d.staff[0].booked.some(b => b.what.startsWith("ALD Mine Show")), "staff see who's booked on what, narrowed by name");

    // A member whose Budget tab is hidden
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "ask"], allProductions: false, hiddenSections: ["budget"] }) } });
    const m2 = await login(member.email);
    ok((await look(m2, "budgets")).status === 403 && (await look(m2, "schedule")).status === 200, "staff with the Budget tab hidden get schedules but not budgets");
  } finally {
    await db.staffAssignment.deleteMany({ where: { productionId: { in: ids } } });
    for (const id of ids) await db.production.delete({ where: { id } }).catch(() => {});
  }
});
