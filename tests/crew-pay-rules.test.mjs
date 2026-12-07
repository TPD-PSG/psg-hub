import { run } from "./lib.mjs";
import { hoursOf, overnightHours, crewPay, freelancePay, readUplift, breakHours, readSafe, cleanSafe, DEFAULT_SAFE, dayCharge, chargeAsDayRate, payAsDayRate } from "../lib/crewPayRules.ts";

// Pay rules (Toby, 7 Dec 2026): crew by the hour (every hour worked, topped up to the role's minimum
// call, no overtime, a fixed uplift an hour between 23:00 and 08:00); freelancers by the day (a day
// covers 12 hours, 6 hours or less is a half day, over 12 adds a half day). Rules only: no data.
export default () => run("crew-pay-rules", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const t = (call, end, split) => ({ call, end, split: split ? { call: split[0], end: split[1] } : null });

  ok(hoursOf(t("08:00", "18:00")) === 10 && hoursOf(t("22:00", "03:00")) === 5 && hoursOf(t("08:00", "12:00", ["19:00", "23:30"])) === 8.5 && hoursOf(t(null, null)) === null, "hours: a day, overnight, a split; none without times");
  ok(overnightHours(t("08:00", "18:00")) === 0 && overnightHours(t("20:00", "02:00")) === 3 && overnightHours(t("22:00", "09:00")) === 9 && overnightHours(t("05:00", "10:00")) === 3, "overnight hours fall between 23:00 and 08:00");
  ok(overnightHours(t("06:00", "12:00", ["21:00", "00:30"])) === 3.5, "a split's overnight hours count too");

  const rate = { hourRate: 15, minHours: 4 };
  const day = crewPay(t("08:00", "18:30"), rate, 3);
  ok(day.breakHours === 1 && day.paidHours === 9.5 && day.amount === 142.5 && day.uplift === 0, "crew: every hour less the unpaid hour's break, at the hourly rate, no overtime");
  const short = crewPay(t("09:00", "11:00"), rate, 3);
  ok(short.hours === 2 && short.paidHours === 4 && short.amount === 60, "topped up to the minimum call");
  const night = crewPay(t("22:00", "06:00"), { hourRate: 15, minHours: null }, 3);
  ok(night.paidHours === 7 && night.overnight === 7 && night.uplift === 21 && night.amount === 126, "overnight: £3 an hour extra for 23:00 to 06:00 (the break comes off the basic)");
  // Safe working (7 Dec 2026): an unpaid hour's break on shifts over 5 hours; a split's gap is its break
  ok(breakHours(t("08:00", "13:00")) === 0 && breakHours(t("08:00", "13:15")) === 1 && breakHours(t("08:00", "12:00", ["13:00", "18:00"])) === 0, "the break: none at 5 hours, an hour over 5, none on a split");
  ok(crewPay(t("08:00", "14:00"), { hourRate: 15, minHours: 6 }, 0).paidHours === 6, "…then topped up to the minimum call");
  ok(crewPay(t("08:00", "18:00"), { hourRate: 10, minHours: null }, 0, { ...DEFAULT_SAFE, breakMinutes: 30 }).amount === 95 && crewPay(t("08:00", "18:00"), { hourRate: 10, minHours: null }, 0, { ...DEFAULT_SAFE, breakMinutes: 0 }).amount === 100, "the break as set (30 minutes, or none)");
  ok(JSON.stringify(readSafe(null)) === JSON.stringify(DEFAULT_SAFE) && readSafe('{"maxDay":12,"breakMinutes":"x"}').maxDay === 12 && readSafe('{"breakMinutes":"x"}').breakMinutes === 60 && readSafe("nope").minRest === 11, "settings: 14-hour day, 11 hours' rest, an hour's break after 5 unless set");
  ok(cleanSafe({ maxDay: 14, minRest: 11, breakAfter: 5, breakMinutes: 60 }).data?.breakMinutes === 60 && cleanSafe({ maxDay: 30, minRest: 11, breakAfter: 5, breakMinutes: 60 }).error && cleanSafe({ maxDay: 14, minRest: "", breakAfter: 5, breakMinutes: 60 }).error, "settings out of range are refused");
  ok(crewPay(t("08:00", "18:00"), { hourRate: null, minHours: null }, 3) === null, "no hourly rate: nothing worked out");

  const fr = { dayRate: 300, halfDayRate: 160 };
  ok(freelancePay(6, fr).amount === 160 && freelancePay(6.5, fr).amount === 300 && freelancePay(12, fr).amount === 300 && freelancePay(12.5, fr).amount === 460, "freelancers: half day to 6 hours, a day to 12, a day and a half over 12");
  ok(freelancePay(null, fr).kind === "day", "no times booked: a day");
  // Client charges (7 Dec 2026)
  const hr = { chargeUnit: "hour", chargeRate: 30, chargeHalfDayRate: null, chargeHours: 10 }, dy = { chargeUnit: "day", chargeRate: 250, chargeHalfDayRate: 140, chargeHours: null };
  ok(dayCharge(hr, 8) === 240 && dayCharge(hr, null) === 300 && dayCharge({ ...hr, chargeHours: null }, null) === null, "charged by the hour: hours worked, else the usual hours");
  ok(dayCharge(dy, 6) === 140 && dayCharge(dy, 14) === 250 && dayCharge({ ...dy, chargeHalfDayRate: null }, 5) === 125 && dayCharge({ ...dy, chargeUnit: "job" }, 8) === null && dayCharge({ ...dy, chargeRate: null }, 8) === null, "by the day: a half day at 6 hours or less; the job isn't daily; no charge, nothing");
  ok(chargeAsDayRate(hr) === 300 && chargeAsDayRate(dy) === 250 && chargeAsDayRate({ ...hr, chargeHours: null }) === null, "as a day rate for the staffing coster");
  ok(payAsDayRate({ workerType: "crew", dayRate: 0, hourRate: 18, minHours: 4, chargeHours: 10 }) === 180 && payAsDayRate({ workerType: "crew", dayRate: 0, hourRate: 18, minHours: 4, chargeHours: null }) === null && payAsDayRate({ workerType: "freelancer", dayRate: 300, hourRate: null, minHours: null, chargeHours: null }) === 300, "pay as a day: crew hourly × usual hours, freelancers the day rate");
  ok(readUplift("£2.50") === 2.5 && readUplift("0") === 0 && readUplift("-1") === null && readUplift("x") === null, "the uplift setting");
});
