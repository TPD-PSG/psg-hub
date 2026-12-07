import crypto from "crypto";
import { run } from "./lib.mjs";

// Replacing TeamTrack, switch-over (7 Dec 2026): the checklist for switching TeamTrack off, and the
// next crew pay day's pay run listed person by person to tick off against TeamTrack by hand. Own test
// data (example.test, "ZZ SW"); the checklist and ticks are put back as they were at the end.
export default () => run("teamtrack-switchover", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const tag = crypto.randomBytes(3).toString("hex");
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const put = (who, url, body) => who(url, { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  const made = { crew: [], plans: [] };
  const keepList = await db.setting.findUnique({ where: { key: "teamtrackSwitchover" } });
  let compareKey = null, keepCompare = null;
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);

    // The checklist
    let d = await json(await a("/api/crew/switch-over"));
    ok(d.items?.length === 10 && d.items[0].key === "people" && d.items.at(-1).key === "off" && d.canEdit, "the checklist: people first, switch-off last");
    ok(d.items.find(i => i.key === "selfbill")?.hint?.includes("crew have signed") && d.items.find(i => i.key === "people")?.hint?.includes("TeamTrack ID"), "with counts from the Hub to help");
    ok((await put(m, "/api/crew/switch-over", { key: "people", done: true })).status === 403, "people without the Crew area can't tick it");
    ok((await put(a, "/api/crew/switch-over", { key: "nope", done: true })).status === 400, "only items on the list");
    d = await json(await put(a, "/api/crew/switch-over", { key: "rates", done: true }));
    const rates = d.items.find(i => i.key === "rates");
    ok(rates?.done?.by && rates.done.at, "a tick keeps who and when");
    d = await json(await put(a, "/api/crew/switch-over", { key: "rates", done: false }));
    ok(!d.items.find(i => i.key === "rates").done, "and can be taken off");

    // A worked day for the next pay day
    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const day = iso(-9);
    const kim = await db.crew.create({ data: { name: `ZZ SW Kim ${tag}`, discipline: "LX", worksFor: "psg", workerType: "crew", email: `sw-kim-${tag}@example.test` } });
    made.crew.push(kim.id);
    await db.crewPersonRate.create({ data: { crewId: kim.id, position: null, dayRate: 0, hourRate: 20 } });
    const pc = { days: [{ id: "w1", date: day, label: "" }], roles: [{ id: "wr", role: "ZZ SW hand", type: "crew", kit: null }], cells: { "wr:w1": { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null } } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ SW job ${tag}`, status: "confirmed", content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const pick = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "wr", crewId: kim.id, dayIds: JSON.stringify(["w1"]), status: "times_confirmed", toldAt: new Date(), token: `zzsw${tag}${Date.now()}abcdefghijkl` } });
    await db.crewPickTime.create({ data: { pickId: pick.id, date: day, call: "08:00", end: "18:00", status: "confirmed", confirmedById: admin.id, confirmedAt: new Date() } });

    // The side-by-side pay run
    ok((await m("/api/crew/switch-over/compare")).status === 403 && (await f("/api/crew/switch-over/compare")).status === 403, "pay shows for admins and Finance only");
    d = await json(await a("/api/crew/switch-over/compare"));
    ok(Array.isArray(d.payDays) && d.payDay?.payDay >= iso(0) && d.payDay.shiftsTo >= day, "it opens on the next crew pay day, which takes this day");
    compareKey = `teamtrackCompare:${d.payDay.payDay}`;
    keepCompare = await db.setting.findUnique({ where: { key: compareKey } });
    const row = d.rows?.find(r => r.key === `p${kim.id}`);
    ok(row && row.days === 1 && row.total > 0 && row.lines.length === 1 && row.lines[0].includes(`ZZ SW job ${tag}`) && !row.tick, "Kim's day worked and pay, as the Hub will pay it");
    ok(row?.problems.some(p => p.startsWith("Self-billing agreement")), "with anything that would stop the self-bill");
    ok((await a("/api/crew/switch-over/compare?payDay=2027-01-05")).status === 400, "only real pay days");
    const P = d.payDay.payDay;
    ok((await put(a, "/api/crew/switch-over/compare", { payDay: P, key: `p${kim.id}`, ok: false })).status === 400, "'Different' needs a note");
    d = await json(await put(a, "/api/crew/switch-over/compare", { payDay: P, key: `p${kim.id}`, ok: false, note: "TeamTrack has 2 more hours" }));
    let t = d.rows.find(r => r.key === `p${kim.id}`).tick;
    ok(t?.ok === false && t.note === "TeamTrack has 2 more hours" && t.by && d.differ >= 1, "marked different, with what and who");
    d = await json(await put(a, "/api/crew/switch-over/compare", { payDay: P, key: `p${kim.id}`, ok: true }));
    t = d.rows.find(r => r.key === `p${kim.id}`).tick;
    ok(t?.ok === true && d.checked >= 1, "then matches once it's sorted");
    d = await json(await put(a, "/api/crew/switch-over/compare", { payDay: P, key: `p${kim.id}`, clear: true }));
    ok(!d.rows.find(r => r.key === `p${kim.id}`).tick, "a tick can be undone");
    ok((await put(a, "/api/crew/switch-over/compare", { payDay: P, key: "x1; drop", ok: true })).status === 400, "only real rows");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    if (keepList) await db.setting.update({ where: { key: "teamtrackSwitchover" }, data: { value: keepList.value } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: "teamtrackSwitchover" } }).catch(() => {});
    if (compareKey) {
      if (keepCompare) await db.setting.update({ where: { key: compareKey }, data: { value: keepCompare.value } }).catch(() => {});
      else await db.setting.deleteMany({ where: { key: compareKey } }).catch(() => {});
    }
  }
});
