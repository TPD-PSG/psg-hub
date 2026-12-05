import { run } from "./lib.mjs";

// Which show a report email belongs to (5 Dec 2026: two Sleeping Beautys ran at once, one at Harrow
// Arts Centre saved as "Sleeping Beauty " with a space, and a report went to the other).
// Nothing here calls Claude or Microsoft.
export default () => run("report-match", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { matchCandidates, decideBeforeReading, decideFromReport, placesFor, namesPlace } = await import("../lib/reportMatch.ts");
  const { attentionFrom, attentionReason } = await import("../lib/importAttention.ts");

  const harrow = { id: 5, name: "Sleeping Beauty ", places: ["Harrow Arts Centre", "Harrow"] };
  const other = { id: 9, name: "Sleeping Beauty", places: ["Theatre Royal Windsor", "Windsor"] };
  const ids = l => l.map(x => x.id).sort((a, b) => a - b).join(",");

  ok(ids(matchCandidates("Show 1 sleeping beauty.", [harrow])) === "5", "a stray space at the end of a show's name doesn't stop it matching");
  ok(ids(matchCandidates("Show 1 sleeping beauty.", [harrow, other])) === "5,9", "both same-named shows are candidates");
  const jack = { id: 1, name: "Jack and the Beanstalk" }, drag = { id: 2, name: "Jack and the Beanstalk DRAG" };
  ok(ids(matchCandidates("Jack and the Beanstalk DRAG show report 3", [jack, drag])) === "2" && ids(matchCandidates("Jack and The Beanstalk Show Report 17", [jack, drag])) === "1", "the longest matching name still wins");
  ok(ids(matchCandidates("Curious Incident report 12", [{ id: 3, name: "Curious Incident - UK Tour" }])) === "3", "part of a name split on a dash still matches");
  ok(matchCandidates("MORSE Show Report #83", [harrow, jack]).length === 0 && matchCandidates("Sleeping Beautyland report", [harrow]).length === 0, "a show not in the Hub, or a longer word, matches nothing");

  const none = new Set();
  ok(decideBeforeReading([harrow], none, [])?.by === "name", "one show of that name: no question");
  ok(decideBeforeReading([harrow, other], new Set([5]), [])?.id === 5, "the sender's earlier reports went to Harrow, so this one does");
  ok(decideBeforeReading([harrow, other], new Set([5, 9]), ["Show 2 Sleeping Beauty Windsor"])?.id === 9, "a sender who reports for both doesn't decide it; the town in the subject does");
  ok(decideBeforeReading([harrow, other], none, ["Show 1 sleeping beauty.", "Please see attached the show report from the first show today."]) === null, "nothing to go on before reading: undecided");
  ok(decideFromReport([harrow, other], ["Harrow Arts Centre"])?.id === 5 && decideFromReport([harrow, other], ["The Royal, Windsor"])?.id === 9, "the venue in the report settles it");
  ok(decideFromReport([harrow, other], ["Arts Centre"]) === null && decideFromReport([harrow, other], [null]) === null, "a vague venue or none: the Hub asks rather than guess");
  ok(!namesPlace("Theatre Royal", "Theatre Royal Windsor") && namesPlace("Windsor's Theatre Royal", "Theatre Royal Windsor"), "common words like Theatre and Royal alone don't count as a match");

  const tour = { venue: null, venueRef: null, tourStops: [
    { startDate: "2026-11-24", endDate: "2026-11-29", venue: { name: "Lyceum", city: "Sheffield" } },
    { startDate: "2026-12-01", endDate: "2026-12-06", venue: { name: "Grand Opera House", city: "Belfast" } },
  ] };
  ok(placesFor(tour, "2026-12-04T21:00:00Z").join("|") === "Grand Opera House|Belfast", "a tour's place is the stop it's at that night");
  ok(placesFor({ venue: "Harrow Arts Centre", venueRef: { name: "Harrow Arts Centre", city: "Harrow" } }, "2026-12-04").includes("Harrow"), "a sit-down show's place is its venue and town");

  ok(attentionReason("which_show") === "which_show", "an undecided email goes on the list");
  const a = attentionFrom([{ subject: "Show 1 sleeping beauty.", status: "which_show", messageId: "m1", choices: [{ id: 5, name: "Sleeping Beauty", place: "Harrow Arts Centre" }, { id: 9, name: "Sleeping Beauty", place: "Theatre Royal Windsor" }] }]);
  ok(a.items[0]?.reason === "which_show" && a.items[0].messageId === "m1" && a.items[0].choices.length === 2, "…with the shows to choose from");
});
