import { run } from "./lib.mjs";
import { hoursOf, overnightHours, crewPay, freelancePay, readUplift } from "../lib/crewPayRules.ts";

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
  ok(day.paidHours === 10.5 && day.amount === 157.5 && day.uplift === 0, "crew: every hour at the hourly rate, no overtime");
  const short = crewPay(t("09:00", "11:00"), rate, 3);
  ok(short.hours === 2 && short.paidHours === 4 && short.amount === 60, "topped up to the minimum call");
  const night = crewPay(t("22:00", "06:00"), { hourRate: 15, minHours: null }, 3);
  ok(night.paidHours === 8 && night.overnight === 7 && night.uplift === 21 && night.amount === 141, "overnight: £3 an hour extra for 23:00 to 06:00");
  ok(crewPay(t("08:00", "18:00"), { hourRate: null, minHours: null }, 3) === null, "no hourly rate: nothing worked out");

  const fr = { dayRate: 300, halfDayRate: 160 };
  ok(freelancePay(6, fr).amount === 160 && freelancePay(6.5, fr).amount === 300 && freelancePay(12, fr).amount === 300 && freelancePay(12.5, fr).amount === 460, "freelancers: half day to 6 hours, a day to 12, a day and a half over 12");
  ok(freelancePay(null, fr).kind === "day", "no times booked: a day");
  ok(readUplift("£2.50") === 2.5 && readUplift("0") === 0 && readUplift("-1") === null && readUplift("x") === null, "the uplift setting");
});
