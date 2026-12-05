import { run } from "./lib.mjs";

// Round 4 audit, step 2 (5 Dec 2026): money over a run of days, moving a run, and one-at-a-time work.
export default () => run("round4-money", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { jobPay, jobCharge, shiftRun } = await import("../lib/crewRun.ts");
  const { onlyOne } = await import("../lib/onlyOne.ts");
  const three = JSON.stringify([{ label: "In", date: "2026-12-08", days: 1 }, { label: "Show", date: "2026-12-09", days: 1 }, { label: "Out", date: "2026-12-10", days: 0.5 }, { label: "Paperwork", date: null, days: 0.5 }]);

  ok(jobPay({ payRate: 250, payUnit: "day", hours: null, runDays: three }) === 750, "a run is paid the day rate × its days (3 days = £750, not £250)");
  ok(jobPay({ payRate: 250, payUnit: "day", hours: null, runDays: null }) === 250, "a one-day job is paid the day rate");
  ok(jobPay({ payRate: 20, payUnit: "hour", hours: 7.5, runDays: three }) === 150, "hourly pay is the rate × hours");
  ok(jobPay({ payRate: null, payUnit: "day", hours: null, runDays: three }) === null, "no rate, no pay");
  ok(jobPay({ payRate: 250, payUnit: "day", hours: null, runDays: "not json" }) === 250, "a broken run counts as one day, not an error");
  ok(jobCharge({ chargeRate: 300, runDays: three }) === 900, "a run is charged by the day too");
  ok(jobCharge({ chargeRate: 300, runDays: null }) === 300, "a one-day job is charged once");
  ok(jobCharge({ chargeRate: null, runDays: three }) === null, "no charge rate, no charge");

  const moved = shiftRun(JSON.parse(three), 2);
  ok(moved.map(d => d.date).join(",") === "2026-12-10,2026-12-11,2026-12-12,", "moving a run shifts every dated day the same");
  ok(moved[3].date === null && moved[2].days === 0.5, "undated days stay undated, half days stay half");
  ok(shiftRun([{ label: "", date: "2026-12-31", days: 1 }], 1)[0].date === "2027-01-01", "a run moves over the year end");
  ok(shiftRun([{ label: "", date: "2027-03-28", days: 1 }], -1)[0].date === "2027-03-27", "a run moves back across the clocks changing");

  let made = 0;
  const work = () => onlyOne("t:1", async () => { await new Promise(r => setTimeout(r, 30)); made++; return "made"; }, () => "busy");
  const [a, b] = await Promise.all([work(), work()]);
  ok(made === 1 && a === "made" && b === "busy", "two at once: one does the work, the other is told it's under way");
  ok((await work()) === "made" && made === 2, "after it finishes, the next one runs");
  let threw = false;
  await onlyOne("t:2", async () => { throw new Error("x"); }, () => "busy").catch(() => { threw = true; });
  ok(threw && (await onlyOne("t:2", async () => "again", () => "busy")) === "again", "a failure doesn't leave the lock stuck");
});
