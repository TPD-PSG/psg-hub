import { run } from "./lib.mjs";
import { readValue, readSizes, readCheckList, normKey, SIZE_FIELDS } from "../lib/venueSizesCore.ts";

// Shared venue directory, part 2 (6 Dec 2026): sizes read from the tech spec text into numbers. Toby's rule:
// never guess. One clear size goes in; anything else waits for staff with a suggestion. Own test venue, removed at the end.
export default () => run("venue-sizes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, , admin] = users;
  const json = r => r.json().catch(() => ({}));
  const sure = (t, m = "length", k = "") => { const r = readValue(t, m, k); return r && r.sure ? r.value : null; };
  const guess = (t, m = "length", k = "") => { const r = readValue(t, m, k); return r && !r.sure ? r.value : null; };

  // ── Reading one line ────────────────────────────────────────────────────
  ok(sure("15.44m") === 15440 && sure("10 metres") === 10000 && sure("3200mm") === 3200 && sure("320 cm") === 3200, "metric sizes read in millimetres");
  ok(sure("34' 6\"") === 10516 && sure("34ft") === 10363, "feet and inches read too");
  ok(sure("10.5m (34ft 5in)") === 10500, "the same size in metres and feet counts as one size (metric wins)");
  ok(sure("6.2m To Pelmet") === 6200, "words around a single size are fine");
  ok(guess("14.50m (wall to wall); 7.25m centre line to each wall") === 14500, "two different sizes: not sure, the first is the suggestion");
  ok(guess("Dock Door 1: 1890mm; Dock Door 2: 3340mm") === 1890, "other numbers in the line make it unsure");
  ok(guess("17m (Except 1 & 2 - 15m)") === 17000, "exceptions make it unsure");
  ok(readValue("See Tech Spec", "length") === null && readValue("None", "length") === null, "a line with no numbers is left alone");
  ok(sure("2050", "length", "doorWidthMm") === 2050 && sure("8.5", "length", "proscWidthM") === 8500, "a bare number counts only when its name says the unit");
  const bare = readValue("12", "length", "Stage Width");
  ok(bare && !bare.sure && Number.isNaN(bare.value), "a bare number with no unit goes to staff with no suggestion");
  ok(sure("350KG", "weight") === 350 && sure("0.5 t", "weight") === 500, "weights read in kilograms");
  ok(guess("500/300kg UDL", "weight") === 300, "two weights: unsure");
  ok(sure("58", "count") === 58 && sure("40 counterweight sets", "count") === 40 && guess("48 hemp sets, 4 motorised bars", "count") === 48, "bar counts: a plain count is sure, a mixed one isn't");

  // ── A whole tech spec ───────────────────────────────────────────────────
  ok(normKey("Wing Width (PS)") === "wingwidthps", "keys are matched without spaces or brackets");
  const specs = {
    stage: { "Stage Width": "14.50m (wall to wall); 7.25m centre line to each wall", "Proscenium Width": "10.38m", heightToGrid: "14m", "Wing Width (PS)": "4.5m", "Wing Width (OP)": "6.5m", power: "See Tech Spec" },
    loadIn: { doorWidthMm: "2050", "Access Height": "Dock Door 1: 1890mm; Dock Door 2: 3340mm" },
    rigging: { swl: "350KG", "Number of Bars": "48 hemp sets, 4 motorised bars" },
  };
  const { fill, check } = readSizes(specs, {});
  const filled = Object.fromEntries(fill.map(f => [f.field, f.value]));
  ok(filled.prosWidthMm === 10380 && filled.gridHeightMm === 14000 && filled.doorWidthMm === 2050 && filled.flyBarLimitKg === 350, "clear sizes are filled");
  ok(filled.wingLeftMm === 4500 && filled.wingRightMm === 6500, "PS wing is stage left, OP is stage right");
  const both = "SR/OP wing space 6.50m (prosc to wall); SL/PS wing space 4.50m (prosc to wall)";
  const wl = readSizes({ stage: { "Wing Width (PS)": both } }, {}).check[0], wr = readSizes({ stage: { "Wing Width (OP)": both } }, {}).check[0];
  ok(wl.suggest === 4500 && wr.suggest === 6500, "a wing line giving both sides suggests the figure for the right side");
  ok(check.map(c => c.field).sort().join() === "doorHeightMm,flyBars,stageWidthMm" && check.find(c => c.field === "stageWidthMm").suggest === 14500, "unclear ones wait for staff, with a suggestion");
  ok(!("stageWidthMm" in filled) && !("doorHeightMm" in filled), "nothing unclear is filled");
  const again = readSizes(specs, { prosWidthMm: 9999, stageWidthMm: 14000 });
  ok(!again.fill.some(f => f.field === "prosWidthMm") && !again.check.some(c => c.field === "stageWidthMm"), "a field that already has a value is never touched or asked about");
  ok(readSizes(null, {}).fill.length === 0, "no tech spec, nothing to do");
  ok(readCheckList("{oops").length === 0 && readCheckList('[{"field":"nope"}]').length === 0, "a damaged or unknown check list reads as empty");
  ok(new Set(SIZE_FIELDS.map(f => f.field)).size === SIZE_FIELDS.length, "each field is fed from one place");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const venue = await db.venue.create({ data: { name: "Sizes Test Theatre", type: "theatre", techSpecs: JSON.stringify(specs) } });
  const url = `/api/venues/${venue.id}/sizes`;
  const post = (as, body) => as(url, { method: "POST", body: JSON.stringify(body) });
  try {
    const a = await login(admin.email);
    const c = await login(client.email);

    ok((await post(c, { reread: true })).status === 403, "clients can't run it");
    let r = await post(a, { reread: true });
    let d = await json(r);
    ok(r.status === 200 && d.items.length === 3 && d.readAt, "staff read the tech spec: three sizes to check");
    let detail = await db.venueDetail.findUnique({ where: { venueId: venue.id } });
    let dock = await db.venueDropOff.findUnique({ where: { venueId: venue.id } });
    ok(detail.prosWidthMm === 10380 && detail.gridHeightMm === 14000 && dock.doorWidthMm === 2050 && detail.stageWidthMm === null, "clear sizes land in the directory; unclear ones don't");
    ok((await json(await c(url))).items.length === 3, "anyone who can see venues sees what's waiting");

    r = await post(a, { field: "stageWidthMm", use: true });
    d = await json(r);
    detail = await db.venueDetail.findUnique({ where: { venueId: venue.id } });
    ok(r.status === 200 && detail.stageWidthMm === 14500 && d.items.length === 2, "'Use 14.5 m' puts the suggestion in and clears the question");
    r = await post(a, { field: "doorHeightMm", use: false });
    dock = await db.venueDropOff.findUnique({ where: { venueId: venue.id } });
    ok(r.status === 200 && dock.doorHeightMm === null && (await json(r)).items.length === 1, "'Not this' clears the question and leaves the field empty");
    ok((await post(a, { field: "doorHeightMm", use: true })).status === 404, "a question can only be answered once");
    ok((await post(a, { field: "stageWidthMm" })).status === 400, "an answer must say yes or no");

    // Reading again never overwrites, and doesn't bring back answered questions for filled fields
    await db.venueDetail.update({ where: { venueId: venue.id }, data: { prosWidthMm: 10000 } });
    d = await json(await post(a, { reread: true }));
    detail = await db.venueDetail.findUnique({ where: { venueId: venue.id } });
    ok(detail.prosWidthMm === 10000 && detail.stageWidthMm === 14500, "reading again never changes a size already there");
    ok(d.items.map(i => i.field).sort().join() === "doorHeightMm,flyBars", "a field turned down stays empty, so it's asked about again on a re-read");

    // Saving a section by hand answers its questions
    r = await a(`/api/venues/${venue.id}/directory`, { method: "PUT", body: JSON.stringify({ section: "rigging", values: { flyBars: 52 } }) });
    ok(r.status === 200 && (await json(await a(url))).items.map(i => i.field).join() === "doorHeightMm", "saving a section by hand clears that section's questions");

    // A tech spec import reads sizes for the new venue straight away
    const fresh = await db.venue.create({ data: { name: "Sizes Test Fresh", type: "theatre", techSpecs: JSON.stringify({ stage: { "Grid Height": "18m" } }) } });
    try {
      await post(a, { reread: true }); // this venue only
      ok((await db.venue.findUnique({ where: { id: fresh.id } })).sizesReadAt === null, "reading one venue doesn't touch the others");
    } finally {
      await db.venue.delete({ where: { id: fresh.id } }).catch(() => {});
    }
    ok((await a(`/api/venues/${venue.id + 100000}/sizes`)).status === 404, "an unknown venue is a 404");
  } finally {
    await db.venue.delete({ where: { id: venue.id } }).catch(() => {});
  }
});
