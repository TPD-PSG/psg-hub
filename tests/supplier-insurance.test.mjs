import { run } from "./lib.mjs";

// Supplier insurance (12 Dec 2026): reading the form, and when it counts as run out or running out (Stage Door
// warns contractors on the tablet and lists them on the duty manager's dashboard).
export default () => run("supplier-insurance", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const I = await import("../lib/supplierInsurance.ts");
  const f = I.insuranceFields({ insuranceProvider: " Hiscox ", insuranceExpiry: "2027-01-03", insuranceCover: "" });
  ok(f.insuranceProvider === "Hiscox" && f.insuranceExpiry.toISOString() === "2027-01-03T00:00:00.000Z" && f.insuranceCover === null && f.insurancePolicyNo === undefined, "the form's insurance is tidied, blanks clear and fields left out stay as they are");
  ok("error" in I.insuranceFields({ insuranceExpiry: "next week" }) && I.insuranceFields({ insuranceExpiry: "" }).insuranceExpiry === null, "a date that isn't a date is refused, a blank date clears it");
  const now = new Date("2026-12-12T15:00:00.000Z");
  ok(I.insuranceState("2026-12-11", now) === "expired" && I.insuranceState("2026-12-12", now) === "soon" && I.insuranceState("2027-01-11", now) === "soon" && I.insuranceState("2027-01-12", now) === "ok" && I.insuranceState(null, now) === null, "run out before today, running out within 30 days, otherwise fine");
});
