import { run } from "./lib.mjs";

// Which show a report email belongs to (5 Dec 2026: "Show 1 sleeping beauty." went to an empty
// duplicate "Sleeping Beauty" instead of the Harrow show, saved as "Sleeping Beauty " with a space).
export default () => run("report-match", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { matchProduction } = await import("../lib/reportMatch.ts");
  const at = "2026-12-04T21:21:55Z";
  const harrow = { id: 5, name: "Sleeping Beauty ", startDate: "2026-11-26", endDate: "2026-12-29" };
  const empty = { id: 9, name: "Sleeping Beauty" };

  ok(matchProduction("Show 1 sleeping beauty.", [harrow], at) === 5, "a stray space at the end of a show's name doesn't stop it matching");
  ok(matchProduction("Show 1 sleeping beauty.", [empty, harrow], at) === 5, "with two shows of the same name, the one running that night wins over an empty duplicate");
  const old = { id: 2, name: "Sleeping Beauty", startDate: "2025-11-20", endDate: "2025-12-30" };
  ok(matchProduction("Show 1 sleeping beauty.", [old, harrow], at) === 5 && matchProduction("Show 3 Sleeping Beauty", [old, harrow], "2025-12-01T20:00:00Z") === 2, "…and last year's run gets last year's reports");
  ok(matchProduction("Show 1 sleeping beauty.", [{ id: 9, name: "Sleeping Beauty" }, { id: 4, name: "Sleeping Beauty" }], at) === 4, "otherwise the older one");

  const jack = { id: 1, name: "Jack and the Beanstalk" }, drag = { id: 2, name: "Jack and the Beanstalk DRAG" };
  ok(matchProduction("Jack and the Beanstalk DRAG show report 3", [jack, drag], at) === 2 && matchProduction("Jack and The Beanstalk Show Report 17", [jack, drag], at) === 1, "the longest matching name still wins");
  ok(matchProduction("Curious Incident report 12", [{ id: 3, name: "Curious Incident - UK Tour" }], at) === 3, "part of a name split on a dash still matches");
  ok(matchProduction("MORSE Show Report #83", [harrow, jack], at) === null, "a show not in the Hub matches nothing");
});
