import { run, BASE } from "./lib.mjs";
import { ampsIn, checkPower, checkStop } from "../lib/riderCheckCore.ts";
import { templateRider, copyRider, parseRider, fromRow, toRow, nextVersion, callsByPhase, isSubHeading, RiderInputError, cleanContactPicks, resolveContacts, fillHaulage, cleanVenueNotes, riderForVenue, releasedStatus, riderFilename, startsPage, cleanReply, latestReplies, cleanRiderRead, mergeRead, cleanPictureMeta, pictureSize, PICTURE_LIMITS } from "../lib/riderCore.ts";

// Production riders (14 Dec 2026). Stage 1: PSG's standard template, copying another show's rider, the
// rules for saving, and who can see and change it. Stage 2: the contact list, haulage and tour needs
// filled in from the Hub. Stage 3: each venue's own notes and crew calls. Stage 4: sending a venue its
// rider and its no-login link (never really emails: only the checks before sending are tried). Stage 5:
// the venue answers each section on the link. Stage 6: AI reading an existing rider (the rules for putting
// what it read into the form, and the checks before reading; never calls the AI). Stage 7: the rider
// against each venue (sizes, power, known issues, problems raised). Uses its own ZZ test shows, removed at the end.
export default () => run("riders", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof RiderInputError; } };

  // ── The template and the rules ──
  const t = templateRider();
  const keys = t.sections.map(s => s.key);
  ok(["agreement", "company", "running", "crew", "preset", "power", "control", "sfx", "haulage", "scenic", "lighting", "sound", "video", "wardrobe", "other", "contacts"].every(k => keys.includes(k)),
    "the template has PSG's sections");
  ok(keys.indexOf("agreement") === 0 && keys.indexOf("crew") < keys.indexOf("power") && keys.indexOf("other") < keys.indexOf("contacts"), "in PSG's order: agreement first, contacts last");
  ok(/TMA\/BECTU/.test(t.sections.find(s => s.key === "other").body) && /QUOTATION/.test(t.sections.find(s => s.key === "other").body), "the standard TMA/BECTU and quotation lines are filled in");
  ok(t.sections.find(s => s.key === "needs").hidden && !t.sections.find(s => s.key === "lighting").hidden, "the tour-needs section starts off the rider; the rest are on");
  ok(t.crewCalls.some(c => c.phase === "show") && t.crewCalls.some(c => c.phase === "load_out") && t.notesPage, "crew calls start with load in, show call and load out; notes page on");
  ok(callsByPhase(t.crewCalls).map(g => g.label).join() === "Load in,Show call,Load out", "crew calls print grouped load in, show call, load out");

  const p = parseRider({ ...t, title: "  ", company: [{ count: "12", role: " Performers " }, { count: 1, role: "" }], crewCalls: [{ phase: "nope", lines: [{ dept: "Stage", count: 6 }, { dept: "Flys", count: 0 }, { dept: "", count: 2 }] }] });
  ok(p.title === "TECHNICAL RIDER" && p.company.length === 1 && p.company[0].count === 12 && p.company[0].role === "Performers", "blank title is TECHNICAL RIDER; blank roles dropped; numbers read");
  ok(p.crewCalls[0].phase === "other" && p.crewCalls[0].lines.length === 1, "an unknown call is 'other'; departments with no number or name are dropped");
  ok(throws(() => parseRider({ sections: [{ kind: "text", title: "" }] })), "every section needs a heading");
  // Page breaks as in Curious, Prima Facie and Morse: crew call, haulage, each department, other information and contacts
  const brk = t.sections.filter(startsPage).map(s => s.key).join();
  ok(brk === "crew,haulage,scenic,lighting,sound,video,wardrobe,other,contacts", "the PDF starts PSG's usual sections on a new page, as the show riders do");
  const pb = parseRider({ ...t, sections: t.sections.map(s => s.key === "power" ? { ...s, newPage: true } : s.key === "sound" ? { ...s, newPage: false } : s.key === "agreement" ? { ...s, newPage: "yes" } : s) });
  const by = k => pb.sections.find(s => s.key === k);
  ok(startsPage(by("power")) && !startsPage(by("sound")) && by("agreement").newPage === undefined && !startsPage({ key: null }), "a section's New page tick is kept either way, and new sections run on");
  // Pictures: what the page sends with one, and how big it prints
  ok(throws(() => cleanPictureMeta({ width: 10, height: 10 })) && throws(() => cleanPictureMeta({ sectionId: "s1", width: 0, height: 10 })) && throws(() => cleanPictureMeta({ sectionId: "../x", width: 10, height: 10 })), "a picture needs its section and a real size");
  ok(cleanPictureMeta({ sectionId: "s1", caption: "  Sound Mix Position ", width: 3000, height: 2000 }).caption === "Sound Mix Position", "its caption is tidied");
  const big = pictureSize(3000, 2000, 174, 241), tall = pictureSize(1000, 4000, 174, 241), small = pictureSize(300, 150, 174, 241);
  ok(Math.round(big.w) === 174 && Math.round(big.h) === 116, "a big drawing prints the width of the page, in proportion");
  ok(Math.round(tall.h) === 241 && tall.w < 174, "a tall one is never taller than a page");
  ok(Math.round(small.w) === 51 && Math.round(small.h) === 25, "a small photo isn't stretched past its own size");
  ok(throws(() => parseRider({ company: [{ count: 1.5, role: "x" }] })) && throws(() => parseRider({ company: [{ count: -1, role: "x" }] })), "numbers are whole and never negative");
  ok(throws(() => parseRider({ sections: "x" })) && throws(() => parseRider({ sections: Array(61).fill({ title: "a" }) })), "junk or too many sections refused");
  const dup = parseRider({ sections: [{ id: "a", title: "One" }, { id: "a", title: "Two" }] });
  ok(dup.sections[0].id !== dup.sections[1].id && dup.sections[0].kind === "text", "two sections never share an id");
  const back = fromRow({ ...toRow(t), sections: "not json" });
  ok(back.sections.length === 0 && back.company.length === t.company.length, "a damaged saved list comes back empty, not as an error");
  const cp = copyRider(t);
  ok(cp.sections[0].id === t.sections[0].id && cp.company[0].id !== t.company[0].id && cp.sections[0].body === t.sections[0].body, "a copy keeps the wording and section ids, with fresh table rows");
  ok(nextVersion({ version: 2, sentAt: "2026-12-01", changedAt: "2026-12-02" }) === 3 && nextVersion({ version: 2, sentAt: "2026-12-02", changedAt: "2026-12-01" }) === 2 && nextVersion({ version: 1, sentAt: null, changedAt: null }) === 1,
    "it goes out as the next version only when changed after sending");
  ok(isSubHeading("TRIGGER WARNINGS") && isSubHeading("Ball Drop:") && !isSubHeading("*PLEASE NOTE, WE ENDEAVOUR") && !isSubHeading("The show travels in 2 x 13.6M Trailers."), "capital lines and 'Heading:' print as sub-headings");

  // ── Stage 2: filled in from the Hub ──
  const picks = cleanContactPicks([{ key: "contact:5", role: " CSM " }, { key: "contact:5" }, { key: "user:2" }, { key: "crew:1" }, { key: "contact:x" }]);
  ok(picks.length === 2 && picks[0].role === "CSM" && picks[1].key === "user:2", "contact picks: contacts and PSG team only, each once");
  const opts = [
    { key: "user:2", group: "PSG team", name: "ZZ PM", role: null, company: "Production Solutions Group", email: "zz-pm@example.test", phone: null },
    { key: "contact:5", group: "Contacts", name: "ZZ CSM", role: "Company Stage Manager", company: null, email: null, phone: "07000" },
  ];
  const res = resolveContacts([...picks, { key: "contact:99", role: "" }], opts);
  ok(res.length === 2 && res[0].name === "ZZ CSM" && res[0].printRole === "CSM" && res[1].printRole === "Production Management", "the list prints in the picked order, with the role typed or theirs; someone gone is left out");
  const hb = templateRider().sections.find(x => x.key === "haulage").body;
  const filled = fillHaulage(hb, [{ haulageCompany: "ZZ Haulage", vehicleInfo: "2 x 13.6m trailers" }, { haulageCompany: "ZZ Haulage", vehicleInfo: null }]);
  ok(/^The show is being moved by: ZZ Haulage$/m.test(filled) && /^The show travels in: 2 x 13.6m trailers$/m.test(filled) && /dead's trailer/.test(filled), "haulage fills the haulier and trucks, keeping the rest");
  ok(fillHaulage("Our own words", [{ haulageCompany: "ZZ Vans", vehicleInfo: null }]).startsWith("The show is being moved by: ZZ Vans\nOur own words") && fillHaulage("x", []) === "x", "with no such line it's added at the top; no haulage changes nothing");

  // ── Stage 3: a venue's own version ──
  const vn = cleanVenueNotes({ a: "  Park round the back ", b: "", zz: "not a section", c: "x".repeat(5000) }, ["a", "b", "c"]);
  ok(vn.a === "Park round the back" && !("b" in vn) && !("zz" in vn) && vn.c.length === 4000, "venue notes: the rider's sections only, blanks dropped, kept to a limit");
  const ownCalls = [{ id: "k1", phase: "load_in", when: "SUNDAY", lines: [{ dept: "Stage", count: 8 }], note: "" }];
  ok(riderForVenue(t, { crewCalls: ownCalls }).crewCalls[0].when === "SUNDAY" && riderForVenue(t, { crewCalls: null }).crewCalls === t.crewCalls, "a venue with its own crew calls gets those; otherwise the rider's");

  // ── Stage 4: sending ──
  ok(releasedStatus("triage") === "rider_released" && releasedStatus(null) === "rider_released" && releasedStatus("in_venue") === "in_venue", "sending moves Triage to Rider released, never back from further on");
  ok(riderFilename("ZZ Show!", 3, "The ZZ Theatre") === "technical-rider-zz-show-the-zz-theatre-v3.pdf", "the PDF is named after the show, venue and version");

  // ── Stage 5: answers ──
  const rp = cleanReply({ sectionId: "a", status: "problem", text: " No 63A outlet ", name: " ZZ Tech " }, ["a"]);
  ok(rp.status === "problem" && rp.text === "No 63A outlet" && rp.name === "ZZ Tech", "an answer keeps its section, status, words and name");
  ok(cleanReply({ sectionId: "a", status: "ok", name: "ZZ" }, ["a"]).text === null, "OK needs no words");
  ok(throws(() => cleanReply({ sectionId: "a", status: "problem", name: "ZZ" }, ["a"])) && throws(() => cleanReply({ sectionId: "a", status: "note", text: "x", name: "Z" }, ["a"])), "a problem needs words; everyone gives a name");
  ok(throws(() => cleanReply({ sectionId: "b", status: "ok", name: "ZZ" }, ["a"])) && throws(() => cleanReply({ sectionId: "a", status: "maybe", name: "ZZ" }, ["a"])), "only the rider's sections, and only OK / Problem / Note");
  const lr = latestReplies([{ sectionId: "a", createdAt: "2026-12-01", n: 1 }, { sectionId: "a", createdAt: "2026-12-03", n: 2 }, { sectionId: "b", createdAt: "2026-12-02", n: 3 }]);
  ok(lr.a.n === 2 && lr.b.n === 3, "the newest answer per section counts");

  // ── Stage 6: reading an existing rider ──
  const rd = cleanRiderRead({
    tourLabel: "UK TOUR 2099", company: [{ count: 12, role: "Performers" }], running: [], power: [{ dept: "Sound", supply: "63A 1Ø" }],
    crewCalls: [{ phase: "load_in", when: "MONDAY 09:00 – 22:00", lines: [{ dept: "Stage", count: 6 }], note: "" }],
    sections: [
      { key: "lighting", title: "LIGHTING", body: "Lighting Designer: ZZ LD" },
      { key: null, title: "Workshops", body: "A schools workshop on Wednesday." },
      { key: "made_up", title: "", body: "dropped: no heading" },
      { key: "scenic", title: "Scenic", body: "" },
    ],
  });
  ok(rd.sections.length === 2 && rd.sections[1].key === null && rd.crewCalls[0].lines[0].count === 6, "what was read is cleaned: unknown keys and empty sections dropped");
  ok(cleanRiderRead("junk").sections.length === 0 && cleanRiderRead({ company: "x" }).company.length === 0, "a broken answer reads as nothing, not an error");
  const mr = mergeRead(t, rd);
  const ms = mr.rider.sections;
  ok(ms.find(x => x.key === "lighting").body === "Lighting Designer: ZZ LD" && ms.find(x => x.key === "lighting").id === t.sections.find(x => x.key === "lighting").id, "a template section gets the file's wording, keeping its place");
  ok(ms.findIndex(x => x.title === "Workshops") === ms.findIndex(x => x.kind === "contacts") - 1, "a section of its own goes in before the contact list");
  ok(mr.rider.company[0].role === "Performers" && mr.rider.running === t.running && mr.rider.tourLabel === "UK TOUR 2099" && mr.filled === 5, "tables the file has replace the template's; the rest are kept");

  // ── Stage 7: checking against venues ──
  ok(ampsIn("2 x 125A 3ph, 63 amps and a 13A socket").join() === "125,63,13" && ampsIn("power lock").length === 0, "amps are read from power wording");
  const pc = checkPower([{ dept: "Lighting", supply: "200A power lock" }, { dept: "Sound", supply: "63A 1Ø" }, { dept: "Video", supply: "from LX" }, { dept: "Spare", supply: "" }], "400A TPN DSL, 63A single phase SR");
  ok(pc.length === 3 && pc[0].result === "pass" && /400A/.test(pc[0].why) && pc[1].result === "pass" && pc[2].result === "unknown", "power: listed amps count as listed (to confirm); no amps in the rider's line is to check by hand");
  ok(checkPower([{ dept: "Lighting", supply: "400A" }], "125A 3 phase")[0].result === "fail" && checkPower([{ dept: "Lighting", supply: "400A" }], "")[0].result === "unknown" && checkPower([{ dept: "Lighting", supply: "400A" }], "ask the TM")[0].result === "unknown",
    "too little listed won't work; no power details is to ask, never a pass");
  const sc = checkStop({ needs: { prosWidthMm: 9000 }, sizes: { detail: { prosWidthMm: 9500 } }, power: [{ dept: "LX", supply: "200A" }], venuePower: "400A", fitNotes: [], problems: 0 });
  ok(sc.result === "pass" && sc.summary === "Everything checked looks fine", "a venue where everything fits looks fine");
  const sc2 = checkStop({ needs: { prosWidthMm: 9000 }, sizes: { detail: { prosWidthMm: 9500 } }, power: [], venuePower: null, fitNotes: ["Reverse in off the main road"], problems: 2 });
  ok(sc2.result === "fail" && /2 problems raised/.test(sc2.summary) && /1 known venue issue/.test(sc2.summary), "problems the venue raised count as won't work; known issues are listed");
  ok(checkStop({ needs: null, sizes: {}, power: [], venuePower: null, fitNotes: [], problems: 0 }).result === "none", "nothing to check: says so");

  // ── The API ──
  const show = await db.production.create({ data: { name: "ZZ Rider Test Show", type: "tour", isTour: true } });
  const other = await db.production.create({ data: { name: "ZZ Rider Other Show", type: "play" } });
  await db.productionTeam.create({ data: { productionId: show.id, userId: freelancer.id } });
  try {
    const a = await login(admin.email), f = await login(freelancer.email), c = await login(client.email), m = await login(member.email);
    const url = `/api/productions/${show.id}/rider`;
    let r = await a(url);
    let j = await json(r);
    ok(r.status === 200 && j.rider === null && j.canEdit === true, "a show with no rider: none yet, staff can start one");
    ok((await c(url)).status === 403 && (await m(url)).status === 403, "people not on the show can't see it");
    r = await f(url, { method: "POST", body: JSON.stringify({ from: "template" }) });
    ok(r.status === 403, "a freelancer on the show can't start one");

    r = await a(url, { method: "POST", body: JSON.stringify({ from: "template" }) });
    j = await json(r);
    ok(r.status === 201 && j.rider.sections.length === t.sections.length && j.rider.version === 1, "staff start one from the template");
    ok((await a(url, { method: "POST", body: JSON.stringify({ from: "template" }) })).status === 409, "a show has one rider");
    r = await f(url);
    const fj = await json(r);
    ok(r.status === 200 && fj.rider && fj.canEdit === false, "a freelancer on the show can read it but not edit");
    ok((await f(url, { method: "PUT", body: JSON.stringify(fj.rider) })).status === 403, "and can't save it");

    const rider = j.rider;
    rider.tourLabel = "UK TOUR 2099";
    rider.power = [{ dept: "Lighting", supply: "200A power lock" }];
    rider.sections = rider.sections.filter(s => s.key !== "video");
    r = await a(url, { method: "PUT", body: JSON.stringify(rider) });
    j = await json(r);
    ok(r.ok && j.rider.tourLabel === "UK TOUR 2099" && j.rider.power[0].supply === "200A power lock" && !j.rider.sections.some(s => s.key === "video"), "staff save changes, including removing a section");
    r = await a(url, { method: "PUT", body: JSON.stringify({ ...rider, updatedAt: "2000-01-01T00:00:00.000Z" }) });
    ok(r.status === 409, "a save on top of someone else's newer changes is refused");
    r = await a(url, { method: "PUT", body: JSON.stringify({ ...j.rider, company: [{ count: "x", role: "Cast" }] }) });
    ok(r.status === 400 && /whole number/.test((await json(r)).error), "a bad number is refused in plain words");

    // Stage 2: contact list, haulage and tour needs come with the rider
    const contact = await db.productionContact.create({ data: { productionId: show.id, name: "ZZ Rider Contact", role: "CSM", email: "zz-rider-contact@example.test" } });
    const otherContact = await db.productionContact.create({ data: { productionId: other.id, name: "ZZ Not This Show" } });
    await db.haulageMovement.create({ data: { productionId: show.id, haulageCompany: "ZZ Rider Haulage", vehicleInfo: "1 x 7.5t", fromLocation: "A", toLocation: "B", departureAt: new Date() } });
    await db.productionFitNeeds.create({ data: { productionId: show.id, prosWidthMm: 9000 } });
    j = await json(await a(url));
    ok(j.rider.contactOptions.some(o => o.key === `contact:${contact.id}`) && !j.rider.contactOptions.some(o => o.key === `contact:${otherContact.id}`), "staff can pick from this show's contacts only");
    ok(j.rider.haulage[0].haulageCompany === "ZZ Rider Haulage" && j.rider.needs.prosWidthMm === 9000, "the show's haulage and tour needs come with it");
    r = await a(url, { method: "PUT", body: JSON.stringify({ ...j.rider, contactPicks: [{ key: `contact:${contact.id}`, role: "" }, { key: `contact:${otherContact.id}`, role: "" }] }) });
    j = await json(r);
    ok(r.ok && j.rider.contacts.length === 1 && j.rider.contacts[0].name === "ZZ Rider Contact" && j.rider.contacts[0].printRole === "CSM", "saving the contact list keeps only this show's people");
    const fv = await json(await f(url));
    ok(fv.rider.contacts.length === 1 && fv.rider.contactOptions === undefined && fv.rider.haulage === undefined, "viewers see the list on the rider, not everyone who could be on it");

    // Stage 6: reading a file (checks only)
    const readUrl = `/api/productions/${show.id}/rider/read`;
    const fileForm = (name, type, text) => { const fd = new FormData(); fd.append("file", new Blob([text], { type }), name); return fd; };
    const postForm = (who, fd) => fetch(BASE + readUrl, { method: "POST", body: fd, headers: { cookie: who.cookie } });
    ok((await postForm(f, fileForm("r.pdf", "application/pdf", "%PDF"))).status === 403, "only staff can read a rider file");
    ok((await postForm(a, new FormData())).status === 400, "no file: refused");
    ok((await postForm(a, fileForm("plan.png", "image/png", "x"))).status === 400, "a photo isn't a rider");

    // Sent, then changed: it'll go out as the next version
    await db.productionRider.update({ where: { productionId: show.id }, data: { sentAt: new Date(Date.now() - 60_000) } });
    j = await json(await a(url));
    await a(url, { method: "PUT", body: JSON.stringify(j.rider) });
    j = await json(await a(url));
    ok(j.rider.version === 1 && j.rider.nextVersion === 2, "changed after sending: goes out as V2");

    // Stage 3: venue changes
    const venue = await db.venue.create({ data: { name: "ZZ Rider Venue", type: "theatre", city: "ZZ Town" } });
    try {
      const stop = await db.tourStop.create({ data: { productionId: show.id, venueId: venue.id, stopNumber: 1 } });
      const stopElsewhere = await db.tourStop.create({ data: { productionId: other.id, venueId: venue.id, stopNumber: 1 } });
      const vurl = `/api/productions/${show.id}/rider/venues`;
      let vl = await json(await a(vurl));
      ok(Array.isArray(vl) && vl.length === 1 && vl[0].tourStopId === stop.id && vl[0].venueName === "ZZ Rider Venue" && !Object.keys(vl[0].notes).length, "a tour's venues are its tour stops, with no changes yet");
      const cur = await json(await a(url));
      const haul = cur.rider.sections.find(x => x.key === "haulage").id;
      r = await a(vurl, { method: "PUT", body: JSON.stringify({ tourStopId: stop.id, notes: { [haul]: "Dock on Side Street", nope: "x" }, crewCalls: ownCalls }) });
      vl = await json(r);
      ok(r.ok && vl[0].notes[haul] === "Dock on Side Street" && !("nope" in vl[0].notes) && vl[0].crewCalls[0].when === "SUNDAY", "staff save a venue's notes and own crew calls");
      ok((await json(await f(vurl)))[0].notes[haul] === "Dock on Side Street", "the show's team can see each venue's changes");
      ok((await f(vurl, { method: "PUT", body: JSON.stringify({ tourStopId: stop.id, notes: {} }) })).status === 403, "only staff change them");
      ok((await a(vurl, { method: "PUT", body: JSON.stringify({ tourStopId: stopElsewhere.id, notes: {} }) })).status === 400, "another show's tour stop is refused");
      ok((await a(vurl, { method: "PUT", body: JSON.stringify({ tourStopId: null, notes: {} }) })).status === 400, "a tour needs a stop picked");
      // Stage 4: sending and the venue link
      await db.venueContact.create({ data: { venueId: venue.id, name: "ZZ Venue Tech", role: "Technical Manager", email: "zz-venue-tech@example.test" } });
      const surl = `/api/productions/${show.id}/rider/venues/send`;
      const si = await json(await a(`${surl}?stop=${stop.id}`));
      ok(si.venueName === "ZZ Rider Venue" && si.people[0].group === "Venue" && si.people[0].ticked && si.link === null, "who it can go to: the venue's contacts first and ticked, no link yet");
      ok(!JSON.stringify(si.people).includes("@example.test"), "email addresses stay on the server");
      ok((await f(`${surl}?stop=${stop.id}`)).status === 403 && (await a(`${surl}?stop=${stopElsewhere.id}`)).status === 400, "staff only, and only this show's stops");
      const pdf = Buffer.from("%PDF-1.4 test").toString("base64");
      const post = b => a(surl, { method: "POST", body: JSON.stringify({ stop: stop.id, ...b }) });
      ok((await post({ pdf: "bm90IGEgcGRm", version: si.version, to: [si.people[0].key] })).status === 400, "something that isn't a PDF isn't sent");
      ok((await post({ pdf, version: si.version + 5, to: [si.people[0].key] })).status === 409, "a PDF made for another version isn't sent");
      ok((await post({ pdf, version: si.version, extra: ["not an email"] })).status === 400, "a typed address that isn't an email is refused");
      ok((await post({ pdf, version: si.version })).status === 400, "nobody picked: refused");
      if (!si.mailReady) ok((await post({ pdf, version: si.version, to: [si.people[0].key] })).status === 503, "with email not set up, sending says so");
      r = await post({ linkOnly: true });
      const link = (await json(r)).link;
      const token = link?.split("/rider/")[1];
      ok(r.ok && /^[A-Za-z0-9_-]{20,80}$/.test(token ?? ""), "staff can make the venue's link without emailing");
      ok((await json(await post({ linkOnly: true }))).link === link, "the venue keeps the same link");
      let pv = await anon(`/api/rider/${token}`);
      let pj = await json(pv);
      ok(pv.status === 200 && pj.productionName === "ZZ Rider Test Show" && pj.venueName === "ZZ Rider Venue" && pj.venueNotes[haul] === "Dock on Side Street" && pj.rider.crewCalls[0].when === "SUNDAY", "the link shows this venue's rider, with its notes and crew calls, without a login");
      ok(pj.contacts.length === 1 && !("contactOptions" in pj) && !("haulage" in pj), "it shows the contact list, nothing more");
      // Stage 5: answering on the link
      const powerId = pj.rider.sections.find(x => x.key === "power").id;
      const hiddenId = pj.rider.sections.find(x => x.hidden).id;
      const reply = b => anon(`/api/rider/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
      ok((await reply({ sectionId: powerId, status: "problem", name: "ZZ Venue Tech" })).status === 400, "a problem with no words is refused");
      ok((await reply({ sectionId: hiddenId, status: "ok", name: "ZZ Venue Tech" })).status === 400, "a section that isn't on the rider can't be answered");
      r = await reply({ sectionId: powerId, status: "problem", text: "No 63A outlet DSL", name: "ZZ Venue Tech" });
      ok(r.ok && (await json(r)).replies[powerId].status === "problem", "the venue answers a section without a login");
      await reply({ sectionId: haul, status: "ok", name: "ZZ Venue Tech" });
      pj = await json(await anon(`/api/rider/${token}`));
      ok(pj.replies[powerId].text === "No 63A outlet DSL" && pj.replies[haul].status === "ok", "the link shows their answers back");
      let vrow = (await json(await a(vurl)))[0];
      ok(vrow.problems === 1 && vrow.unread === 2 && vrow.replies[powerId].name === "ZZ Venue Tech", "staff see the answers, problems and how many are new");
      ok((await f(vurl, { method: "PATCH", body: JSON.stringify({ tourStopId: stop.id, read: true }) })).status === 403, "only staff mark them read");
      vrow = (await json(await a(vurl, { method: "PATCH", body: JSON.stringify({ tourStopId: stop.id, read: true }) })))[0];
      ok(vrow.unread === 0 && vrow.problems === 1, "marked read: none new, the problem still shows");
      await reply({ sectionId: powerId, status: "ok", text: "Sorted, we'll hire one in", name: "ZZ Venue Tech" });
      vrow = (await json(await a(vurl)))[0];
      ok(vrow.problems === 0 && vrow.unread === 1 && vrow.replies[powerId].status === "ok", "a newer answer replaces the problem");
      ok((await db.riderVenue.findUnique({ where: { token } })).viewedAt !== null, "opening the link is noted");
      ok((await anon(`/api/rider/${"x".repeat(30)}`)).status === 404 && (await anon(`/api/rider/${token}/logo`)).status === 404, "a wrong link, or a show with no logo, finds nothing");
      ok((await anon(`/rider/${token}`)).status === 200, "the venue's page opens without a login");
      await db.production.update({ where: { id: show.id }, data: { archived: true } });
      ok((await anon(`/api/rider/${token}`)).status === 404, "the link stops working when the show is archived");
      await db.production.update({ where: { id: show.id }, data: { archived: false } });
      vl = await json(await a(vurl));
      ok(vl[0].link === link && vl[0].viewedAt && !("link" in (await json(await f(vurl)))[0]), "staff see the link and when it was opened; the team doesn't get the link");

      // Stage 7: the check, per venue
      await db.venueDetail.create({ data: { venueId: venue.id, prosWidthMm: 8000, power: "125A 3 phase" } });
      await db.venueFitNote.create({ data: { venueId: venue.id, text: "ZZ reverse in off the main road" } });
      const ck = await json(await a(`/api/productions/${show.id}/rider/check`));
      const c1 = ck.find(x => x.tourStopId === stop.id);
      ok(c1 && c1.inDirectory && c1.result === "fail" && c1.fit.lines.find(l => l.key === "prosWidthMm").result === "fail", "the check uses Tour needs against the venue's sizes (9 m pros into 8 m won't fit)");
      ok(c1.power[0].result === "fail" && c1.venueNotes[0] === "ZZ reverse in off the main road", "and power against the venue's power, with its known issues");
      ok((await f(`/api/productions/${show.id}/rider/check`)).status === 200 && (await c(`/api/productions/${show.id}/rider/check`)).status === 403, "the show's team can see the check; others can't");

      r = await a(vurl, { method: "PUT", body: JSON.stringify({ tourStopId: stop.id, notes: {}, crewCalls: null }) });
      vl = await json(r);
      ok(r.ok && !Object.keys(vl[0].notes).length && vl[0].crewCalls === null && (await db.riderVenue.count({ where: { tourStopId: stop.id } })) === 1, "clearing them goes back to the rider's own, still one record per stop");
    } finally {
      await db.venue.delete({ where: { id: venue.id } });
    }

    // Pictures under a section (the sound mix position drawing)
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const purl = `/api/productions/${show.id}/rider/pictures`;
    const sound = (await json(await a(url))).rider.sections.find(s => s.key === "sound");
    const addPic = (who, b) => who(purl, { method: "POST", body: JSON.stringify({ sectionId: sound.id, caption: "ZZ Sound Mix Position", width: 1, height: 1, photo: { name: "zz-mix.png", dataUrl: PNG }, ...b }) });
    ok((await addPic(f)).status === 403, "the show's team can't add pictures");
    ok((await addPic(a, { photo: { name: "zz.pdf", dataUrl: "data:application/pdf;base64,JVBERi0=" } })).status === 400 && (await addPic(a, { width: 0 })).status === 400, "only pictures, with a size");
    r = await addPic(a);
    j = await json(r);
    const pic = j.picture;
    ok(r.status === 201 && pic.sectionId === sound.id && pic.caption === "ZZ Sound Mix Position" && pic.url === `${purl}/${pic.id}`, "staff add a picture under a section");
    r = await f(pic.url);
    ok(r.status === 200 && r.headers.get("content-type") === "image/png" && (await r.arrayBuffer()).byteLength > 60, "the show's team can see it");
    ok((await c(pic.url)).status === 403 && (await a(`/api/productions/${other.id}/rider/pictures/${pic.id}`)).status === 404, "others can't, and it only opens under its own show");
    j = await json(await f(url));
    ok(j.rider.pictures.length === 1 && j.rider.pictures[0].id === pic.id, "the rider lists its pictures");
    r = await a(pic.url, { method: "PATCH", body: JSON.stringify({ caption: " ZZ Mix position, row M " }) });
    ok(r.ok && (await json(r)).caption === "ZZ Mix position, row M" && (await f(pic.url, { method: "PATCH", body: JSON.stringify({ caption: "x" }) })).status === 403, "staff change its caption; the team can't");
    const riderRow = await db.productionRider.findUnique({ where: { productionId: show.id }, select: { id: true } });
    const rvPic = await db.riderVenue.create({ data: { riderId: riderRow.id, token: `zz-pic-${Date.now()}-abcdefghijklmnop` } });
    j = await json(await anon(`/api/rider/${rvPic.token}`));
    const vp = j.pictures?.[0];
    ok(vp && vp.url === `/api/rider/${rvPic.token}/pictures/${pic.id}` && vp.caption === "ZZ Mix position, row M", "the venue's link has the picture");
    ok((await anon(vp.url)).status === 200 && (await anon(`/api/rider/${"x".repeat(30)}/pictures/${pic.id}`)).status === 404 && (await anon(pic.url)).status !== 200, "and opens it without a login; a wrong link doesn't, nor the Hub's own address");
    ok(PICTURE_LIMITS.perSection === 12, "up to 12 pictures in a section");

    // Copying
    const list = await json(await a(`/api/productions/${other.id}/rider?copyList=1`));
    ok(Array.isArray(list) && list.some(x => x.productionId === show.id && x.name === "ZZ Rider Test Show"), "other shows' riders are offered to copy");
    ok((await f(`/api/productions/${show.id}/rider?copyList=1`)).status === 403, "only staff get the copy list");
    r = await a(`/api/productions/${other.id}/rider`, { method: "POST", body: JSON.stringify({ from: show.id }) });
    j = await json(r);
    ok(r.status === 201 && j.rider.tourLabel === "UK TOUR 2099" && j.rider.version === 1 && j.rider.sentAt === null && !j.rider.sections.some(s => s.key === "video"), "a copy has the other show's rider, as a fresh V1 not yet sent");
    const cp = j.rider.pictures;
    ok(cp.length === 1 && cp[0].id !== pic.id && cp[0].sectionId === sound.id && cp[0].caption === "ZZ Mix position, row M" && (await a(cp[0].url)).status === 200, "the copy brings the pictures, as its own");
    r = await a(`/api/productions/${other.id}/rider`, { method: "PUT", body: JSON.stringify({ ...j.rider, sections: j.rider.sections.filter(s => s.key !== "sound") }) });
    ok(r.ok && (await json(r)).rider.pictures.length === 0 && (await a(pic.url)).status === 200, "removing a section takes its pictures with it, on that rider only");
    j = await json(await a(`/api/productions/${other.id}/rider`));
    r = await a(pic.url, { method: "DELETE" });
    ok(r.ok && (await a(pic.url)).status === 404 && (await json(await anon(`/api/rider/${rvPic.token}`))).pictures.length === 0, "staff take a picture off");
    ok((await a(`/api/productions/${show.id}/rider`, { method: "POST", body: JSON.stringify({ from: 999999999 }) })).status !== 201, "copying from a show with no rider fails");
    // A show that isn't touring has its own venue
    let ol = await json(await a(`/api/productions/${other.id}/rider/venues`));
    ok(ol.length === 1 && ol[0].tourStopId === null, "a show that isn't touring has one venue, its own");
    r = await a(`/api/productions/${other.id}/rider/venues`, { method: "PUT", body: JSON.stringify({ tourStopId: null, notes: { [j.rider.sections[0].id]: "ZZ note" } }) });
    ol = await json(r);
    ok(r.ok && ol[0].notes[j.rider.sections[0].id] === "ZZ note", "and it can have its own notes");
  } finally {
    await db.production.deleteMany({ where: { id: { in: [show.id, other.id] } } });
  }
});
