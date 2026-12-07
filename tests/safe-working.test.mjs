import { run } from "./lib.mjs";
import { safeWarnings, readOverrideReason, WTD_HOURS } from "../lib/safeWorkingCore.ts";
import { DEFAULT_SAFE } from "../lib/crewPayRules.ts";

// Replacing TeamTrack, stage 5b part 2 (7 Dec 2026): safe working for one person across all their
// bookings. Toby: 14-hour longest day, 11 hours' rest, breaks unpaid (an hour after 5 hours); the
// 48-hour week averaged over 17 weeks for crew. Warnings never block: picking anyway is logged with a
// reason. Own test data, removed at the end. Sends no real email.
export default () => run("safe-working", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  const sh = (date, call, end, label = "", split = null) => ({ date, call, end, split, label });
  ok(safeWarnings([sh("2099-06-02", "08:00", "18:00")], []).length === 0, "an ordinary day on its own: nothing");
  let w = safeWarnings([sh("2099-06-02", "06:00", "22:00")], []);
  ok(w.length === 1 && w[0].includes("16-hour day") && w[0].includes("over 14"), "a 16-hour day is over the longest day");
  w = safeWarnings([sh("2099-06-02", "07:00", "18:00")], [sh("2099-06-01", "08:00", "23:00", "Other job")]);
  ok(w.length === 1 && w[0].includes("only 8 hours' rest") && w[0].includes("Other job") && w[0].includes("under 11"), "8 hours' rest after another job's late finish");
  w = safeWarnings([sh("2099-06-02", "20:00", "02:00")], [sh("2099-06-03", "10:00", "18:00", "Next job")]);
  ok(w.length === 1 && w[0].includes("only 8 hours' rest") && w[0].includes("Next job"), "a finish past midnight runs into the next job's call");
  ok(safeWarnings([sh("2099-06-02", "07:00", "18:00")], [sh("2099-06-01", "08:00", "19:00")]).length === 0, "12 hours' rest is fine");
  ok(safeWarnings([sh("2099-06-02", "08:00", "18:00")], [sh("2099-06-02", "09:00", "17:00")]).length === 0, "the same hours elsewhere is a double booking, warned about separately, not a rest warning");
  ok(safeWarnings([sh("2099-06-01", "08:00", "22:00"), sh("2099-06-02", "07:00", "18:00")], []).length === 0, "within this booking the booking's own checks show it");
  ok(safeWarnings([sh("2099-06-02", "07:00", "18:00")], [sh("2099-06-01", "08:00", "23:00")], { ...DEFAULT_SAFE, minRest: 8 }).length === 0 && safeWarnings([sh("2099-06-02", "06:00", "22:00")], [], { ...DEFAULT_SAFE, maxDay: 16 }).length === 0, "the rules come from the settings");
  // 48 hours: 17 weeks of six 11-hour days (10 hours after the break) = 60 a week
  const heavy = [];
  for (let i = 1; i <= 17 * 7; i++) { const d = new Date(Date.UTC(2099, 0, 1) + i * 86_400_000).toISOString().slice(0, 10); if (i % 7) heavy.push(sh(d, "08:00", "19:00", "Tour")); }
  const next = sh("2099-05-01", "08:00", "19:00");
  w = safeWarnings([next], heavy, DEFAULT_SAFE, true);
  ok(w.some(x => x.includes("hours a week on average over 17 weeks") && x.includes(`over ${WTD_HOURS}`)), "crew over 48 hours a week on average");
  ok(!safeWarnings([next], heavy, DEFAULT_SAFE, false).some(x => x.includes("average")), "freelancers run their own business: no 48-hour check");
  ok(!safeWarnings([next], heavy.filter((_, i) => i % 2), DEFAULT_SAFE, true).some(x => x.includes("average")), "half that is fine");
  ok(readOverrideReason("  They asked\n for it  ") === "They asked for it" && readOverrideReason(5) === "" && readOverrideReason("x".repeat(400)).length === 300, "the reason is tidied");

  // ── Picking on the Hub ──────────────────────────────────────────────────
  const made = { crew: [], plans: [] };
  try {
    const a = await login(admin.email);
    const post = (url, body) => a(url, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
    const eve = await db.crew.create({ data: { name: "ZZ Safe Eve", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    const fay = await db.crew.create({ data: { name: "ZZ Safe Fay", discipline: "LX", worksFor: "psg", workerType: "freelancer", insuranceExpiry: new Date("2100-01-01") } });
    made.crew.push(eve.id, fay.id);
    const cell = (call, end) => ({ count: 2, call, end, split: null, notes: null, kit: null });
    // Eve finishes another job at 23:00 the night before
    const other = await db.crewPlan.create({ data: { name: "ZZ Safe late job", status: "confirmed", content: JSON.stringify({ days: [{ id: "o1", date: "2099-06-01", label: "" }], roles: [{ id: "or", role: "LX", type: "crew" }], cells: { "or:o1": cell("08:00", "23:00") } }) } });
    made.plans.push(other.id);
    await db.crewPlanPick.create({ data: { planId: other.id, roleId: "or", crewId: eve.id, dayIds: JSON.stringify(["o1"]), status: "confirmed", token: `zzsafe${Date.now()}abcdefghijklmnop` } });
    // A cancelled job the same night doesn't count
    const gone = await db.crewPlan.create({ data: { name: "ZZ Safe cancelled", status: "cancelled", content: JSON.stringify({ days: [{ id: "g1", date: "2099-06-01", label: "" }], roles: [{ id: "gr", role: "LX", type: "crew" }], cells: { "gr:g1": cell("08:00", "23:30") } }) } });
    made.plans.push(gone.id);
    await db.crewPlanPick.create({ data: { planId: gone.id, roleId: "gr", crewId: fay.id, dayIds: JSON.stringify(["g1"]), status: "confirmed", token: `zzsafeg${Date.now()}abcdefghijklmnop` } });

    const plan = await db.crewPlan.create({ data: { name: "ZZ Safe early call", status: "pencil", pmId: admin.id, content: JSON.stringify({ days: [{ id: "k1", date: "2099-06-02", label: "In" }], roles: [{ id: "kr", role: "LX", type: "crew" }, { id: "kl", role: "LX long", type: "freelancer" }], cells: { "kr:k1": cell("07:00", "18:00"), "kl:k1": cell("06:00", "22:00") } }) } });
    made.plans.push(plan.id);
    const P = `/api/crew/plans/${plan.id}/people`;

    let r = await post(P, { roleId: "kr", crewId: eve.id });
    let d = await json(r);
    ok(r.status === 409 && d.clash && d.safety?.length === 1 && d.safety[0].includes("8 hours' rest") && d.error.includes("Safe working") && d.error.includes("ZZ Safe late job"), "picking Eve warns: 8 hours' rest after the late job");
    ok((await db.crewPlanPick.count({ where: { planId: plan.id } })) === 0, "nothing picked yet");
    r = await post(P, { roleId: "kr", crewId: eve.id, confirmClash: true, reason: "  She asked for the early call " });
    d = await json(r);
    ok(r.status === 201 && d.picks?.some(k => k.crewId === eve.id), "picked anyway");
    ok(d.overrides?.length === 1 && d.overrides[0].name === "ZZ Safe Eve" && d.overrides[0].role === "LX" && d.overrides[0].reason === "She asked for the early call" && d.overrides[0].warnings[0].includes("8 hours' rest") && d.overrides[0].by, "logged: who, the warning, why, by whom");

    r = await post(P, { roleId: "kl", crewId: fay.id });
    d = await json(r);
    ok(r.status === 409 && d.safety?.length === 1 && d.safety[0].includes("16-hour day") && !d.error.includes("cancelled"), "Fay: a 16-hour day (her cancelled job doesn't count)");
    r = await post(P, { roleId: "kl", crewId: fay.id, confirmClash: true });
    ok(r.status === 201, "picked anyway with no reason");
    d = await json(await a(P));
    ok(d.overrides?.length === 2 && d.overrides[0].name === "ZZ Safe Fay" && d.overrides[0].reason === null, "the booking lists both, newest first");
    ok((await db.crewSafetyOverride.count({ where: { planId: plan.id } })) === 2, "kept with the booking");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: { startsWith: "ZZ Safe " } }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
  }
});
