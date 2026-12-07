import { run } from "./lib.mjs";
import { gridDays, span, byDay, clashOn, clashes, filterPeople, sortPeople, cellClass, isBankHoliday } from "../lib/crewGridCore.ts";

// Replacing TeamTrack, stage 2c (7 Dec 2026): the crew grid. People × days by crew booking status,
// with other work, leave and can't-work days; clashes; filters; another company's work as Busy.
// Own test data (example.test), removed at the end.
export default () => run("crew-grid", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(isBankHoliday("2026-12-25") && isBankHoliday("2026-12-28") && !isBankHoliday("2026-12-24"), "bank holidays are shaded (stage 5e)");
  const days = gridDays("2099-05-06", 2);
  ok(days.length === 14 && days[0] === "2099-05-04" && gridDays("2099-05-06", 99).length === 56, "whole weeks from the Monday, up to 8");
  ok(span("2099-05-04", "2099-05-06").join() === "2099-05-04,2099-05-05,2099-05-06", "every day between");
  const b = (group, status, ds) => ({ kind: "booking", label: group, status, group, days: ds });
  const ann = { key: "c1", id: 1, kind: "crew", name: "Ann", type: "freelancer", discipline: "Rigger", entries: [b("cp1", "confirmed", ["2099-05-04", "2099-05-05"]), b("cp2", "pencil", ["2099-05-05"])] };
  const bob = { key: "c2", id: 2, kind: "crew", name: "Bob", type: "crew", discipline: "LX", entries: [b("cp1", "quote", ["2099-05-06"]), { kind: "off", label: "Can't work", group: "off2", days: ["2099-05-06"] }] };
  const cat = { key: "c3", id: 3, kind: "crew", name: "Cat", type: "freelancer", discipline: "Sound", entries: [{ kind: "work", label: "Show", group: "p1", days: ["2099-05-04"] }, { kind: "leave", label: "Holiday", group: "lv1", days: ["2099-05-04"] }] };
  const dan = { key: "s9", id: 9, kind: "staff", name: "Dan", type: "staff", discipline: "Staff", entries: [] };
  ok(byDay(ann, days)["2099-05-05"].length === 2 && byDay(ann, days)["2099-05-06"].length === 0, "what's on each day");
  ok(clashOn(byDay(ann, days)["2099-05-05"]) && !clashOn(byDay(ann, days)["2099-05-04"]), "two jobs on one day clash");
  ok(!clashOn(byDay(bob, days)["2099-05-06"]) && clashOn(byDay(cat, days)["2099-05-04"]), "a quote (not told) doesn't clash; work on a day off does");
  const cl = clashes([ann, bob, cat, dan], days);
  ok(cl.length === 2 && cl.some(c => c.person === "Ann" && c.date === "2099-05-05") && cl.some(c => c.person === "Cat"), "the clash list");
  const all = [ann, bob, cat, dan];
  ok(filterPeople(all, days, { types: ["crew"] }).map(p => p.name).join() === "Bob", "filter by worker type");
  ok(filterPeople(all, days, { statuses: ["pencil"] }).map(p => p.name).join() === "Ann", "filter by booking status");
  ok(filterPeople(all, days, { busyOnly: true }).map(p => p.name).join() === "Ann,Bob,Cat" && filterPeople(all, days, { clashOnly: true }).map(p => p.name).join() === "Ann,Cat", "people with work; clashes only");
  ok(filterPeople(all, days, { q: "lx" }).map(p => p.name).join() === "Bob", "search names and departments");
  ok(sortPeople([dan, cat, bob, ann], days).map(p => p.name).join() === "Ann,Bob,Cat,Dan", "booked people first, then freelancer, crew, staff");
  ok(cellClass(b("x", "confirmed", [])).includes("green") && cellClass({ kind: "off", days: [] }).includes("red"), "colours by status and kind");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const made = { plans: [], crew: [], entity: null };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    ok((await f("/api/crew/grid")).status === 403, "freelancers can't see the grid");
    const mk = data => db.crew.create({ data: { worksFor: "psg", ...data } }).then(c => (made.crew.push(c.id), c));
    const gAnn = await mk({ name: "ZZ Grid Ann", discipline: "Rigger", workerType: "freelancer", email: "grid-ann@example.test" });
    const gBob = await mk({ name: "ZZ Grid Bob", discipline: "LX", workerType: "crew", isFreelance: false });
    await db.crewUnavailable.create({ data: { crewId: gBob.id, startDate: new Date("2099-05-05"), endDate: new Date("2099-05-05") } });
    made.entity = await db.entity.create({ data: { name: "ZZ Grid other co", slug: `zz-grid-${Date.now().toString(36)}` } });
    const cell = { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const content = { days: [{ id: "g1", date: "2099-05-04", label: "In" }, { id: "g2", date: "2099-05-05", label: "Out" }], roles: [{ id: "gr", role: "Rigger", type: "freelancer" }], cells: { "gr:g1": cell, "gr:g2": cell } };
    const p1 = await db.crewPlan.create({ data: { name: "ZZ Grid job one", content: JSON.stringify(content) } });
    const p2 = await db.crewPlan.create({ data: { name: "ZZ Grid secret job", entityId: made.entity.id, content: JSON.stringify(content) } });
    made.plans.push(p1.id, p2.id);
    const tok = n => `zzgrid${n}${Date.now()}abcdefghijkl`;
    await db.crewPlanPick.create({ data: { planId: p1.id, roleId: "gr", crewId: gAnn.id, dayIds: JSON.stringify(["g1", "g2"]), status: "confirmed", token: tok(1) } });
    await db.crewPlanPick.create({ data: { planId: p2.id, roleId: "gr", crewId: gAnn.id, dayIds: JSON.stringify(["g2"]), status: "pencil", token: tok(2) } });
    await db.crewPlanPick.create({ data: { planId: p1.id, roleId: "gr", crewId: gBob.id, dayIds: JSON.stringify(["g2"]), status: "pencil", token: tok(3) } });

    let d = await json(await a("/api/crew/grid?from=2099-05-04&weeks=1"));
    const row = n => d.people.find(p => p.name === n);
    ok(d.days?.length === 7 && d.days[0] === "2099-05-04", "a week from Monday");
    ok(row("ZZ Grid Ann").entries.some(e => e.kind === "booking" && e.status === "confirmed" && e.label === "ZZ Grid job one" && e.sub === "Rigger" && e.days.join() === "2099-05-04,2099-05-05"), "Ann's booking, by status, on its days");
    ok(row("ZZ Grid Bob").type === "crew" && row("ZZ Grid Bob").entries.some(e => e.kind === "off" && e.label === "Not available" && e.days.join() === "2099-05-05"), "Bob is typed crew and not available on the 5th");
    ok(clashes(d.people.filter(p => p.name.startsWith("ZZ Grid")), d.days).length === 2, "Ann's two jobs and Bob's booked day off are clashes");

    // A member limited to another company sees the secret job as Busy
    const perms = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
    const other = await db.entity.findFirst({ where: { id: { not: made.entity.id } }, select: { id: true } });
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ ...JSON.parse(perms || "{}"), entityIds: other ? [other.id] : [] }) } });
    try {
      const m2 = await login(member.email);
      d = await json(await m2("/api/crew/grid?from=2099-05-04&weeks=1"));
      const e = d.people?.find(p => p.name === "ZZ Grid Ann")?.entries ?? [];
      ok(e.some(x => x.label === "Busy" && x.href === null && x.status === "pencil") && !JSON.stringify(d).includes("ZZ Grid secret job"), "another company's booking shows as Busy, unnamed");
    } finally { await db.user.update({ where: { id: member.id }, data: { permissions: perms } }); }
    ok((await m("/api/crew/grid?from=nonsense&weeks=99")).status === 200, "bad dates and weeks fall back");
    ok((await a("/crew/bookings/grid")).status === 200, "the Crew grid page opens");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: { startsWith: "ZZ Grid" } }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
  }
});
