import { run } from "./lib.mjs";

// Stage Door people feed (12 Dec 2026): which PSG crew count as at a Stage Door site, and that freelancers and
// crew only show on the days they're booked (gaps in a run included), by London's date.
export default () => run("stage-door-feed", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const F = await import("../lib/stageDoorRules.ts");
  const d = s => new Date(`${s}T00:00:00.000Z`);
  ok(F.atSite(["Unit 2, Cockshute Industrial Estate, Stoke on Trent"]) && F.atSite(["Load out at TWS"]) && F.atSite(["st4 7aw"]) && F.atSite(["PSG Storage – yard"]), "TWS, PSG Storage and the PSG Stoke address count as a Stage Door site");
  ok(!F.atSite(["Lyceum Theatre, London"]) && !F.atSite(["Twscott Road"]) && !F.atSite([null, undefined]), "other places don't, and TWS only counts as a whole word");
  ok(F.bookedOn({ date: d("2026-12-14"), runDays: null }, d("2026-12-14")) && !F.bookedOn({ date: d("2026-12-14"), runDays: null }, d("2026-12-15")), "a one-day job shows only on its day");
  const run2 = JSON.stringify([{ label: "Fit-up", date: "2026-12-14T00:00:00.000Z", days: 2 }, { label: "Get-out", date: "2026-12-18T00:00:00.000Z", days: 1 }]);
  ok(F.bookedOn({ date: d("2026-12-14"), runDays: run2 }, d("2026-12-15")) && !F.bookedOn({ date: d("2026-12-14"), runDays: run2 }, d("2026-12-16")) && F.bookedOn({ date: d("2026-12-14"), runDays: run2 }, d("2026-12-18")), "a run shows on its booked days and not in the gaps");
  ok(F.londonToday(new Date("2026-06-14T23:30:00.000Z")).toISOString() === "2026-06-15T00:00:00.000Z" && F.londonToday(new Date("2026-12-14T23:30:00.000Z")).toISOString() === "2026-12-14T00:00:00.000Z", "today is London's date (summer time included)");
});
