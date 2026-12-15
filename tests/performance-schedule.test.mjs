import { run } from "./lib.mjs";
import { dayBit, indexOverrides, overridesFor, parseTimes, performanceDates, readOverride, showsOn, showsText } from "../lib/performanceCore.ts";
import { performanceDays } from "../lib/pmBillingCore.ts";

// Three-show days (a second matinee) and show times on the performance schedule (15 Dec 2026)
export default () => run("performance-schedule", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  // Mon=bit0 … Sat=bit5. Evenings Tue–Sat, matinees Wed + Sat, a 2nd matinee on Saturday
  const times = { evening: ["", "19:30", "19:30", "19:30", "19:30", "19:30", ""], matinee: ["", "", "14:30", "", "", "11:00", ""], matinee2: ["", "", "", "", "", "15:00", ""] };
  const s = { weekPattern: 0b0111110, matineePattern: 0b0100100, matinee2Pattern: 0b0100000, showTimes: JSON.stringify(times) };
  ok(dayBit("2026-12-14") === 0 && dayBit("2026-12-19") === 5 && dayBit("2026-12-20") === 6, "weekday bits run Monday first");
  const sat = showsOn("2026-12-19", s, new Map());
  ok(sat.map(x => `${x.kind} ${x.time}`).join() === "matinee 11:00,matinee2 15:00,evening 19:30", "a Saturday has three shows in running order, with the weekly times");
  ok(showsText(sat, true) === "M 11:00, M2 15:00, E 19:30" && showsText(showsOn("2026-12-16", s, new Map())) === "Matinee 14:30 · Evening 19:30", "shows read out short and long");
  ok(showsOn("2026-12-14", s, new Map()).length === 0, "Monday is dark");
  ok(parseTimes('{"evening":["7pm","25:00","19:30"]}').evening.join("|") === "||19:30||||", "only real HH:MM times are kept");
  ok(readOverride("matinee2_add")?.kind === "matinee2" && readOverride("matinee_remove")?.kind === "matinee" && readOverride("add")?.kind === "evening" && readOverride("time_matinee2")?.op === "time", "old and new one-off types both read right");

  // One-offs: a Thursday made a three-show day with an earlier evening; a Saturday back to two shows
  const thu = overridesFor("2026-12-17", s, { matinee: { on: true, time: "10:30" }, matinee2: { on: true, time: "14:00" }, evening: { on: true, time: "18:00" } });
  ok(thu.map(o => o.type).sort().join() === "matinee2_add,matinee_add,time_evening,time_matinee,time_matinee2", "a one-off three-show day only stores what differs from the pattern");
  const same = overridesFor("2026-12-19", s, { matinee: { on: true, time: "11:00" }, matinee2: { on: true, time: "15:00" }, evening: { on: true, time: "19:30" } });
  ok(same.length === 0, "a date matching the pattern stores nothing, so it keeps following the pattern");
  const ix = indexOverrides([...thu.map(o => ({ date: "2026-12-17", ...o })), { date: "2026-12-19", type: "matinee2_remove" }]);
  ok(showsText(showsOn("2026-12-17", s, ix), true) === "M 10:30, M2 14:00, E 18:00" && showsOn("2026-12-19", s, ix).length === 2, "the one-off changes apply on their dates");
  const run7 = performanceDates(s, [{ date: "2026-12-28", type: "add", time: null }], "2026-12-14", "2026-12-20");
  ok(run7.map(d => d.date).join() === "2026-12-15,2026-12-16,2026-12-17,2026-12-18,2026-12-19,2026-12-28", "the run's show days, plus a day added outside it");
  ok(performanceDays(0, 0, [], "2026-12-14", "2026-12-20", 0b0000001).join() === "2026-12-14", "PM billing counts a day with only a 2nd matinee as a performance day");

  // Saving: weekly pattern with times, then one date through the day editor
  const tag = String(Date.now()).slice(-6);
  const prod = await db.production.create({ data: { name: `ZZ Three Shows ${tag}`, type: "play", status: "planning" } });
  try {
    const a = await login(admin.email), f = await login(freelancer.email);
    let r = await a(`/api/productions/${prod.id}/performance-schedule`, { method: "PUT", body: JSON.stringify({ weekPattern: s.weekPattern, matineePattern: s.matineePattern, matinee2Pattern: s.matinee2Pattern, showTimes: { ...times, evening: [...times.evening.slice(0, 6), "nonsense"] } }) });
    const saved = await db.performanceSchedule.findUnique({ where: { productionId: prod.id } });
    ok(r.ok && saved.matinee2Pattern === 0b0100000 && parseTimes(saved.showTimes).matinee2[5] === "15:00" && parseTimes(saved.showTimes).evening[6] === "", "the weekly pattern saves the 2nd matinee and the times (bad times dropped)");
    r = await a(`/api/productions/${prod.id}/performance-schedule`, { method: "PATCH", body: JSON.stringify({ date: "2026-12-17", shows: { matinee: { on: true, time: "10:30" }, matinee2: { on: true, time: "14:00" }, evening: { on: true, time: "18:00" } } }) });
    let ov = await db.performanceDateOverride.findMany({ where: { productionId: prod.id } });
    ok(r.ok && ov.length === 5 && ov.find(o => o.type === "time_evening")?.time === "18:00", "a date saved from the day editor");
    r = await a(`/api/productions/${prod.id}/performance-schedule`, { method: "PATCH", body: JSON.stringify({ date: "2026-12-17", shows: { matinee: { on: false }, matinee2: { on: false }, evening: { on: true, time: "19:30" } } }) });
    ov = await db.performanceDateOverride.findMany({ where: { productionId: prod.id } });
    ok(r.ok && ov.length === 0, "changing it back to the pattern leaves no changes on that date");
    await a(`/api/productions/${prod.id}/performance-schedule`, { method: "PATCH", body: JSON.stringify({ date: "2026-12-18", shows: { evening: { on: false } } }) });
    r = await a(`/api/productions/${prod.id}/performance-schedule`, { method: "PATCH", body: JSON.stringify({ date: "2026-12-18", shows: null }) });
    ok(r.ok && (await db.performanceDateOverride.count({ where: { productionId: prod.id } })) === 0, "Use the weekly pattern clears a date");
    ok((await a(`/api/productions/${prod.id}/performance-schedule`, { method: "PATCH", body: JSON.stringify({ date: "17 Dec" }) })).status === 400, "a bad date is refused");
    ok([401, 403, 404].includes((await f(`/api/productions/${prod.id}/performance-schedule`, { method: "PATCH", body: JSON.stringify({ date: "2026-12-18", shows: null }) })).status), "someone off the production can't change it");
  } finally {
    await db.performanceDateOverride.deleteMany({ where: { productionId: prod.id } });
    await db.performanceSchedule.deleteMany({ where: { productionId: prod.id } });
    await db.production.delete({ where: { id: prod.id } });
  }
});
