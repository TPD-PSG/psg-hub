import { run } from "./lib.mjs";
import { NEED_FIELDS, NEED_GROUPS, parseNeeds, needsSet, NeedsInputError, checkVenue, parseNote, cleanRead, NOTE_MAX } from "../lib/fitCheckCore.ts";

// Venue fit check (9 Dec 2026). Part 1: a show's tour needs, kept on the production in mm / kg.
// Part 2: each tour venue checked against them (fits / tight / doesn't fit / not known).
// Part 3: known problems at a venue, and AI reading a show's document (rules only: never calls the AI).
// Uses its own test show, removed at the end.
export default () => run("fit-check", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof NeedsInputError; } };

  // ── The rules ───────────────────────────────────────────────────────────
  const keys = NEED_FIELDS.map(f => f.key);
  ok(new Set(keys).size === keys.length && keys.length === 15, "15 needs, none listed twice");
  ok(["Stage", "Flying", "Get-in", "Trucks"].every(t => NEED_GROUPS.some(g => g.title === t)), "needs are grouped: stage, flying, get-in, trucks");
  const n = parseNeeds({ prosWidthMm: 9000, trucks: 3, truckWeightKg: 26000, notes: "  Needs a level dock  " });
  ok(n.prosWidthMm === 9000 && n.trucks === 3 && n.truckWeightKg === 26000 && n.stageDepthMm === null && n.notes === "Needs a level dock", "saving keeps what's given, clears the rest and tidies the notes");
  ok(throws(() => parseNeeds({ prosWidthMm: 9.5 })) && throws(() => parseNeeds({ trucks: -1 })), "sizes are whole millimetres and never negative");
  ok(throws(() => parseNeeds({ notes: "x".repeat(2001) })) && throws(() => parseNeeds({ notes: 5 })), "notes are text with a limit");
  ok(needsSet(n) === 3 && needsSet(null) === 0, "the panel counts how many needs are set");

  // ── Part 2: the check ───────────────────────────────────────────────────
  const line = (c, k) => c.lines.find(l => l.key === k);
  let c = checkVenue({ prosWidthMm: 9000 }, { detail: { prosWidthMm: 9500 } });
  ok(c.result === "pass" && line(c, "prosWidthMm").why === "0.5 m to spare", "a venue with room to spare fits");
  c = checkVenue({ prosWidthMm: 9000 }, { detail: { prosWidthMm: 9080 } });
  ok(c.result === "tight" && /0.08 m/.test(line(c, "prosWidthMm").why), "within 100 mm is tight");
  ok(checkVenue({ prosWidthMm: 9000 }, { detail: { prosWidthMm: 9000 } }).result === "tight", "exactly enough is tight");
  c = checkVenue({ prosWidthMm: 9000 }, { detail: { prosWidthMm: 8500 } });
  ok(c.result === "fail" && line(c, "prosWidthMm").why === "0.5 m short", "too small doesn't fit, and says by how much");
  c = checkVenue({ prosWidthMm: 9000 }, { detail: null });
  ok(c.result === "unknown" && line(c, "prosWidthMm").have === null, "a size the venue hasn't given is 'not known', never a pass");
  ok(checkVenue(null, { detail: { prosWidthMm: 1 } }).result === "none" && checkVenue({}, {}).lines.length === 0, "no needs set: nothing to check");
  c = checkVenue({ prosWidthMm: 9000, prosHeightMm: 7000, stageDepthMm: 10000 }, { detail: { prosWidthMm: 9050, prosHeightMm: 6000 } });
  ok(c.result === "fail" && c.counts.fail === 1 && c.counts.tight === 1 && c.counts.unknown === 1, "the venue's result is its worst size; counts kept for each");
  ok(checkVenue({ wingEachSideMm: 3000 }, { detail: { wingLeftMm: 4000, wingRightMm: 2500 } }).result === "fail", "the narrower wing counts");
  c = checkVenue({ wingEachSideMm: 3000 }, { detail: { wingLeftMm: 2000 } });
  ok(c.result === "fail" && /Stage left/.test(line(c, "wingEachSideMm").why), "one wing too small fails even if the other isn't known");
  ok(checkVenue({ wingEachSideMm: 3000 }, { detail: { wingLeftMm: 4000 } }).result === "unknown", "one wing big enough, the other not known: not known");
  c = checkVenue({ flyBarLoadKg: 1200 }, { detail: { flyBarLimitKg: 1500 } });
  ok(c.lines[0].need === "1,200 kg" && c.lines[0].have === "1,500 kg" && c.lines[0].why === "300 kg to spare", "bar loads stay in kg, never tonnes");
  const barField = NEED_FIELDS.find(f => f.key === "flyBarLoadKg");
  ok(barField?.inKg === true && NEED_FIELDS.find(f => f.key === "truckWeightKg")?.inKg !== true, "bar load is typed in kg; truck weight stays in tonnes");
  c = checkVenue({ flyBars: 20 }, { detail: { flyingSystem: "none", flyBars: 40 } });
  ok(c.result === "fail" && line(c, "flyBars").why === "The venue has no flying", "fly bars at a venue with no flying don't fit");
  ok(checkVenue({ flyBarLoadKg: 500 }, { detail: { flyBarLimitKg: 520 } }).result === "tight" && checkVenue({ flyBarLoadKg: 500 }, { detail: { flyBarLimitKg: 600 } }).result === "pass", "weights within 5% are tight");
  c = checkVenue({ pieceWidthMm: 2400, pieceHeightMm: 3600, truckLengthMm: 16500, truckWeightKg: 44000 }, { dropOff: { doorWidthMm: 2500, doorHeightMm: 3500, lengthLimitMm: 13600, weightLimitKg: 44000 } });
  ok(line(c, "pieceWidthMm").result === "tight" && line(c, "pieceHeightMm").result === "fail" && line(c, "truckLengthMm").result === "fail" && line(c, "truckWeightKg").result === "tight", "get-in door and truck limits are checked from the dock details");
  // ── Part 3: problem notes and the AI's answer ────────────────────────────
  ok(parseNote("  Trucks reverse in off the main road  ") === "Trucks reverse in off the main road", "a problem note is tidied");
  ok(throws(() => parseNote("")) && throws(() => parseNote("   ")) && throws(() => parseNote(5)) && throws(() => parseNote("x".repeat(NOTE_MAX + 1))), "an empty, non-text or overlong note is refused");
  const read = cleanRead([
    { field: "prosWidthMm", value: 9500, quote: "Minimum pros opening 9.5m" },
    { field: "prosWidthMm", value: 9000, quote: "pros 9m" },
    { field: "trucks", value: 2, quote: "2 x 13.6m trailers" },
    { field: "stageDepthMm", value: 10000, quote: "" },
    { field: "gridHeightMm", value: -5, quote: "grid" },
    { field: "flyBars", value: 2.5, quote: "two and a half bars" },
    { field: "budget", value: 100, quote: "£100" },
    { field: "truckWeightKg", value: 26000.4, quote: "26t gross" },
    "nonsense",
  ]);
  ok(read.length === 3 && read[0].value === 9500 && read.find(r => r.key === "trucks")?.value === 2 && read.find(r => r.key === "truckWeightKg")?.value === 26000, "the AI's answer keeps known needs with sensible numbers, first value wins");
  ok(!read.some(r => r.key === "stageDepthMm"), "a value with no words from the document behind it is dropped: no guessing");
  ok(cleanRead(null).length === 0 && cleanRead({}).length === 0, "a broken answer gives nothing");
  ok(line(checkVenue({ trucks: 3 }, { dropOff: { bays: 1 } }), "trucks").result === "tight" && line(checkVenue({ trucks: 2 }, { dropOff: { bays: 2 } }), "trucks").result === "pass", "fewer dock bays than trucks is tight: they unload in turn");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const prod = await db.production.create({ data: { name: "Fit Check Test Show", type: "tour", isTour: true } });
  const url = `/api/productions/${prod.id}/fit-needs`;
  try {
    await db.productionTeam.createMany({ data: [member, freelancer, client].map(u => ({ productionId: prod.id, userId: u.id })) });
    const a = await login(admin.email), m = await login(member.email), f = await login(freelancer.email), c = await login(client.email);
    const put = (as, body) => as(url, { method: "PUT", body: JSON.stringify(body) });

    let d = await json(await a(url));
    ok(d.needs === null && d.canEdit === true, "a new show has no needs yet; staff can add them");
    let r = await put(m, { stageWidthMm: 12000, prosWidthMm: 9000, prosHeightMm: 7000, pieceWidthMm: 2400, pieceHeightMm: 3600, trucks: 2, truckLengthMm: 13600, notes: "Floor must take screws" });
    d = await json(r);
    ok(r.status === 200 && d.needs.prosWidthMm === 9000 && d.needs.trucks === 2 && d.needs.notes === "Floor must take screws", "staff on the show save its needs");
    const row = await db.productionFitNeeds.findUnique({ where: { productionId: prod.id } });
    ok(row?.updatedById === member.id, "the Hub keeps who changed them last");
    r = await put(m, { prosWidthMm: 9500 });
    d = await json(r);
    ok(d.needs.prosWidthMm === 9500 && d.needs.trucks === null && d.needs.notes === null, "saving again replaces every need");
    ok((await put(m, { prosWidthMm: "nine" })).status === 400, "nonsense sizes are refused with a reason");

    const fd = await f(url);
    ok(fd.status !== 200 || (await json(fd)).canEdit === false, "a freelancer can't edit them");
    ok((await put(f, { prosWidthMm: 1 })).status === 403 && (await put(c, { prosWidthMm: 1 })).status === 403, "freelancers and clients can't change them");
    const other = await db.production.create({ data: { name: "Fit Check Other Show", type: "tour" } });
    try {
      ok((await put(m, {})).status === 200 && [403, 404].includes((await m(`/api/productions/${other.id}/fit-needs`)).status) || member.allProductions, "staff can't see another team's show unless they see every show");
    } finally { await db.production.delete({ where: { id: other.id } }); }
    ok((await db.productionFitNeeds.findUnique({ where: { productionId: prod.id } })).prosWidthMm === null, "an empty save clears them");

    // Part 2 through the Hub: each tour venue checked, and the quick check for one venue
    const fits = await db.venue.create({ data: { name: "Fit Test Big Theatre", type: "theatre", detail: { create: { prosWidthMm: 11000, prosHeightMm: 8000 } } } });
    const small = await db.venue.create({ data: { name: "Fit Test Small Theatre", type: "theatre", detail: { create: { prosWidthMm: 8000 } } } });
    try {
      await put(m, { prosWidthMm: 9000, prosHeightMm: 7000 });
      const s1 = await db.tourStop.create({ data: { productionId: prod.id, venueId: fits.id, stopNumber: 1 } });
      const s2 = await db.tourStop.create({ data: { productionId: prod.id, venueId: small.id, stopNumber: 2 } });
      let fc = await json(await f(`/api/productions/${prod.id}/fit-check`));
      const by = Object.fromEntries((fc.stops ?? []).map(x => [x.stopId, x]));
      ok(fc.hasNeeds === true && by[s1.id]?.result === "pass" && by[s2.id]?.result === "fail", "every tour venue is checked: one fits, one doesn't");
      ok(by[s2.id]?.counts.fail === 1 && by[s2.id]?.counts.unknown === 1, "a venue missing a size says so rather than passing");
      fc = await json(await m(`/api/productions/${prod.id}/fit-check?venueId=${small.id}`));
      ok(fc.venue?.name === "Fit Test Small Theatre" && fc.venue.result === "fail", "the quick check works for a venue before it's added");
      // 14 Dec: the Fit check page (any show, any venue) uses the slim show list and this same check
      const slim = await json(await m("/api/productions?slim=1"));
      const mine = Array.isArray(slim) ? slim.find(x => x.id === prod.id) : null;
      ok(mine && typeof mine.isTour === "boolean", "the Fit check page's show list says whether each show tours");
      const page = await m("/fit-check");
      ok(page.status === 200 && (await page.text()).includes("Fit check"), "the Fit check page opens for staff");
      ok((await m(`/api/productions/${prod.id}/fit-check?venueId=abc`)).status === 400 && (await m(`/api/productions/${prod.id}/fit-check?venueId=999999999`)).status === 404, "a bad or missing venue is refused");
      // Part 3: known problems at a venue, shared by every tour going there
      const notesUrl = `/api/productions/${prod.id}/fit-notes`;
      const addNote = (as, body) => as(notesUrl, { method: "POST", body: JSON.stringify(body) });
      r = await addNote(m, { venueId: small.id, text: "Get-in is up a ramp; tail lift needed" });
      const noteId = (await json(r)).id;
      ok(r.status === 201 && noteId, "staff on a show add a known problem at a venue");
      ok((await addNote(f, { venueId: small.id, text: "x" })).status === 403 && (await addNote(c, { venueId: small.id, text: "x" })).status === 403, "freelancers and clients can't add one");
      ok((await addNote(m, { venueId: small.id, text: "" })).status === 400 && (await addNote(m, { venueId: 999999999, text: "x" })).status === 404, "an empty note or unknown venue is refused");
      fc = await json(await f(`/api/productions/${prod.id}/fit-check`));
      const smallStop = fc.stops.find(x => x.venueId === small.id);
      ok(smallStop?.notes?.length === 1 && smallStop.notes[0].text.startsWith("Get-in is up a ramp") && smallStop.notes[0].canDelete === false && fc.canEdit === false, "everyone on the show sees it, with who added it; only staff can edit");
      const tour2 = await db.production.create({ data: { name: "Fit Check Second Tour", type: "tour" } });
      try {
        const st = await db.tourStop.create({ data: { productionId: tour2.id, venueId: small.id } });
        const fc2 = await json(await a(`/api/productions/${tour2.id}/fit-check`));
        ok(fc2.stops.find(x => x.stopId === st.id)?.notes?.length === 1 && fc2.stops[0].result === "none", "the problem is flagged on every tour going to that venue, even with no needs set");
        ok((await a(`/api/productions/${tour2.id}/fit-check?venueId=${small.id}`).then(json)).venue.notes.length === 1, "and in the quick check when adding the venue");
      } finally { await db.production.delete({ where: { id: tour2.id } }); }
      ok((await m(`${notesUrl}?noteId=${noteId}`, { method: "DELETE" })).status === 200, "whoever added it can remove it");
      const n2 = (await json(await addNote(a, { venueId: small.id, text: "Admin's note" }))).id;
      ok((await m(`${notesUrl}?noteId=${n2}`, { method: "DELETE" })).status === 403 && (await a(`${notesUrl}?noteId=${n2}`, { method: "DELETE" })).status === 200, "others can't remove someone else's note; an admin can");

      // Part 3: reading a document (only the refusals: these tests never call the AI)
      const readUrl = `/api/productions/${prod.id}/fit-needs/read`;
      const upload = (as, name, type) => { const fd = new FormData(); fd.append("file", new Blob(["x"], { type }), name); return as(readUrl, { method: "POST", body: fd }); };
      ok((await upload(f, "rider.pdf", "application/pdf")).status === 403, "freelancers can't have a file read");
      const { readable } = await import("../lib/venueDocReadCore.ts");
      ok(readable("rider.pdf", "application/pdf") === "pdf" && readable("plan.jpg", "image/jpeg") === "image" && readable("rider.exe", "application/octet-stream") === null, "only documents and photos can be read");
      ok((await m(readUrl, { method: "POST", body: new FormData() })).status === 400, "no file, nothing read");

      const other2 = await db.production.create({ data: { name: "Fit Check Hidden Show", type: "tour" } });
      try { ok([403, 404].includes((await f(`/api/productions/${other2.id}/fit-check`)).status), "people not on a show can't check it"); }
      finally { await db.production.delete({ where: { id: other2.id } }); }
    } finally {
      await db.tourStop.deleteMany({ where: { productionId: prod.id } });
      await db.venue.deleteMany({ where: { id: { in: [fits.id, small.id] } } });
    }
  } finally {
    await db.production.delete({ where: { id: prod.id } });
    ok(!(await db.productionFitNeeds.findUnique({ where: { productionId: prod.id } })), "deleting a show deletes its needs");
  }
});
