import { run } from "./lib.mjs";
import { payFridays, actualPayDay, cutoffFor, payDaysBetween, nextPayDays, payDayForShift, readPayRules, typeFields } from "../lib/crewCore.ts";

// Replacing TeamTrack, stage 0 (7 Dec 2026): freelancer or crew on each person, the Crew area permission, and crew
// pay days (1st and 3rd Friday; bank holiday = working day before; shifts up to the Sunday before). Own test
// people, removed at the end; the pay-day rules are put back as they were.
export default () => run("crew-foundation", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Pay-day maths ───────────────────────────────────────────────────────
  ok(payFridays(2026, 12).join() === "2026-12-04,2026-12-18", "the 1st and 3rd Friday of a month");
  ok(actualPayDay("2026-12-18") === "2026-12-18" && cutoffFor("2026-12-18") === "2026-12-13", "an ordinary pay day takes shifts up to the Sunday before");
  ok(actualPayDay("2026-04-03") === "2026-04-02", "a Good Friday pay day moves to the Thursday before");
  ok(actualPayDay("2026-04-03", { cutoffDay: 0, bankHoliday: "after" }) === "2026-04-07", "set to 'after', it skips Easter Monday too");
  ok(actualPayDay("2027-01-01") === "2026-12-31", "New Year's Day moves pay back into the old year");
  const dec = payDaysBetween("2026-12-01", "2026-12-31");
  ok(dec.length === 2 && dec[1].shiftsFrom === "2026-11-30" && dec[1].shiftsTo === "2026-12-13", "each run starts the day after the last one's cut-off");
  ok(payDayForShift("2026-12-13")?.payDay === "2026-12-18" && payDayForShift("2026-12-14")?.payDay === "2026-12-31" && payDayForShift("2026-12-14")?.moved === true, "a shift is paid in the first run whose cut-off it falls before");
  ok(cutoffFor("2026-12-18", { cutoffDay: 1, bankHoliday: "before" }) === "2026-12-14", "the cut-off day is a setting");
  ok(nextPayDays("2026-12-07", 3).map(p => p.payDay).join() === "2026-12-18,2026-12-31,2027-01-15", "the next three pay days");
  ok(readPayRules({ cutoffDay: "9", bankHoliday: "sideways" }).cutoffDay === 0 && readPayRules({}).bankHoliday === "before", "bad saved rules fall back to the defaults");

  // ── Type rules ──────────────────────────────────────────────────────────
  ok(typeFields({}, true).workerType === "freelancer" && typeFields({}, true).worksFor === "psg", "a new person starts as a PSG freelancer");
  ok(typeFields({ isFreelance: false }, false).workerType === "crew" && Object.keys(typeFields({}, false)).length === 0, "the old Freelance tick still works; nothing sent changes nothing");
  ok("error" in typeFields({ workerType: "staff" }, true) && "error" in typeFields({ worksFor: "acme" }, true), "staff and unknown companies are refused for the directory");

  const created = [];
  const saved = await db.setting.findMany({ where: { key: { in: ["crewPayCutoffDay", "crewPayBankHoliday"] } } });
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    // ── People ────────────────────────────────────────────────────────────
    let r = await a("/api/crew", { method: "POST", body: JSON.stringify({ name: "Crew Foundation Test Rigger", discipline: "Rigger", email: "crew-foundation@example.test", workerType: "crew", worksFor: "both" }) });
    let p = await json(r);
    if (p.id) created.push(p.id);
    ok(r.status === 201 && p.workerType === "crew" && p.isFreelance === false && p.worksFor === "both", "a person can be added as crew working for PSG and TWS");
    r = await a(`/api/crew/${p.id}`, { method: "PUT", body: JSON.stringify({ name: p.name, discipline: p.discipline, workerType: "freelancer" }) });
    p = await json(r);
    ok(r.status === 200 && p.workerType === "freelancer" && p.isFreelance === true && p.worksFor === "both", "changing the type keeps the Freelance tick in step and leaves the company alone");
    r = await a(`/api/crew/${p.id}`, { method: "PUT", body: JSON.stringify({ name: p.name, discipline: p.discipline, isFreelance: false }) });
    ok((await json(r)).workerType === "crew", "an older screen's Freelance tick still sets the type");
    ok((await a("/api/crew", { method: "POST", body: JSON.stringify({ name: "Crew Foundation Bad", discipline: "Rigger", workerType: "boss" }) })).status === 400, "a made-up type is refused");

    // ── The Crew area ─────────────────────────────────────────────────────
    ok((await m("/api/crew")).status === 200, "Productions without Crew can still look people up for a show");
    const denied = await m("/api/crew", { method: "POST", body: JSON.stringify({ name: "Crew Foundation No Access", discipline: "Rigger" }) });
    ok(denied.status === 403, "but adding someone needs the Crew area");
    const sneak = await db.crew.findFirst({ where: { name: "Crew Foundation No Access" } });
    if (sneak) created.push(sneak.id);

    // ── Pay days ──────────────────────────────────────────────────────────
    r = await m("/api/crew/pay-days");
    let d = await json(r);
    ok(r.status === 200 && d.upcoming?.length >= 1 && d.canEdit === false && d.rules?.bankHoliday, "anyone who books crew sees the next pay days");
    ok((await m("/api/crew/pay-days", { method: "PUT", body: JSON.stringify({ cutoffDay: 1, bankHoliday: "after" }) })).status === 403, "only admins change the rules");
    ok((await a("/api/crew/pay-days", { method: "PUT", body: JSON.stringify({ cutoffDay: 8, bankHoliday: "before" }) })).status === 400, "a day that isn't a weekday is refused");
    r = await a("/api/crew/pay-days", { method: "PUT", body: JSON.stringify({ cutoffDay: 1, bankHoliday: "after" }) });
    d = await json(r);
    ok(r.status === 200 && d.rules.cutoffDay === 1 && d.rules.bankHoliday === "after" && d.upcoming.every(u => new Date(`${u.shiftsTo}T12:00:00Z`).getUTCDay() === 1), "an admin can move the cut-off, and the pay days follow");
  } finally {
    for (const id of created) await db.crew.delete({ where: { id } }).catch(() => {});
    await db.crew.deleteMany({ where: { name: { startsWith: "Crew Foundation" } } }).catch(() => {});
    await db.setting.deleteMany({ where: { key: { in: ["crewPayCutoffDay", "crewPayBankHoliday"] } } }).catch(() => {});
    for (const s of saved) await db.setting.create({ data: { key: s.key, value: s.value } }).catch(() => {});
  }
});
