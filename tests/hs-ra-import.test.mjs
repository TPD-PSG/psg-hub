import ExcelJS from "exceljs";
import { BASE, run } from "./lib.mjs";
import { AI_SCHEMA, PDF_MAX_PAGES, blankish, cleanImported, fromAiAnswer, guessPhase, importProblems, phasesFrom, refFromNumber, splitNumber } from "../lib/hsRaImportCore.ts";
import { readRaWorkbook } from "../lib/hsRaXlsx.ts";

// Group H&S import (11 Dec 2026): risk assessments from PSG's Excel RAMS workbook, one sheet each, to the
// register, a show's H&S pack or the library of show RAs. The workbook is built here in PSG's layout.
// Part 2: PDFs read by the AI reader in the background. The AI is never called here: only the rules for
// its answer, PDFs refused before reading, and reads already stored. Own test data ("ZZ RI"), removed at the end.

/** One sheet in PSG's template layout. */
function sheet(wb, name, { title, location, desc, hazards, by, position, date }) {
  const ws = wb.addWorksheet(name);
  ws.getCell("A1").value = "ZZ RI SHOW"; ws.getCell("A2").value = "ZZ RI VENUE";
  ws.getCell("A4").value = "PRODUCTION RISK ASSESSMENT";
  for (let r = 7; r <= 9; r++) for (const c of "ABCDEF") ws.getCell(`${c}${r}`).value = title;
  ["In", "Mi", "Mo", "Ma", "Ca"].forEach((h, i) => { ws.getCell(7, 8 + i).value = h; });
  ws.getCell("M7").value = "Who is affected by this?";
  [["Employees", "YES"], ["Contractors", "YES"], ["Public", "NO"], ["Young People", "NO"], ["Pregnant Women", "NO"]].forEach(([l, v], i) => { ws.getCell(8 + i, 13).value = l; ws.getCell(8 + i, 14).value = l; ws.getCell(8 + i, 16).value = v; });
  for (let r = 10; r <= 12; r++) ws.getCell(`A${r}`).value = `LOCATION: ${location}`;
  ws.getCell("A14").value = "Description of Activity:"; ws.getCell("A15").value = desc;
  const head = { A: "Hazard", B: "Possible Effects / Harm", C: "Likelihood", D: "Severity", E: "Risk Factor", F: "Risk Rating Prior to Control Measures being taken", G: "Recommended Control Measures", H: "Recommended Control Measures", K: "Further action required / review timescale", M: "Revised Likelihood", N: "Revised Severity", O: "Revised Risk Factor", P: "Revised Risk Rating" };
  for (const [c, v] of Object.entries(head)) ws.getCell(`${c}17`).value = v;
  let r = 18;
  for (const h of hazards) {
    if (h.hazard != null) ws.getCell(`A${r}`).value = h.hazard;
    if (h.effects) ws.getCell(`B${r}`).value = h.effects;
    if (h.l) ws.getCell(`C${r}`).value = h.l;
    if (h.s) ws.getCell(`D${r}`).value = { formula: "1+1", result: h.s };
    if (h.l && h.s) ws.getCell(`E${r}`).value = h.l * h.s;
    ws.getCell(`G${r}`).value = h.controls; ws.getCell(`H${r}`).value = h.controls;
    if (h.further) ws.getCell(`K${r}`).value = h.further;
    if (h.rl) ws.getCell(`M${r}`).value = h.rl;
    if (h.rs) ws.getCell(`N${r}`).value = h.rs;
    r++;
  }
  r++;
  ws.getCell(`A${r}`).value = "Assessed by:"; ws.getCell(`B${r}`).value = by; ws.getCell(`C${r}`).value = "Position:"; ws.getCell(`F${r}`).value = position;
  ws.getCell(`H${r}`).value = "Signed:"; ws.getCell(`L${r}`).value = "Date:"; ws.getCell(`M${r}`).value = date;
  ws.getCell(`A${r + 2}`).value = "Likelihood:";
}

export default () => run("hs-ra-import", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body) });

  // ── The plain rules ──
  ok(splitNumber("2.1 - Alcohol and Drugs").number === "2.1" && splitNumber("2.1 - Alcohol and Drugs").title === "Alcohol and Drugs" && splitNumber("1A. COVID-19: Protocols").number === "1A" && splitNumber("Housekeeping").number === null, "the file's number comes off the title");
  ok(refFromNumber("PSG", "2.1") === "PSG 02.01" && refFromNumber("PSG", "1A") === null, "a register ref from the file's number when it fits");
  ok(guessPhase("Get-in / Fit-up / Get-out (General)") === "get_in" && guessPhase("Get-out and strike") === "get_out" && guessPhase("Fight choreography") === "rehearsals" && guessPhase("Driving hours") === "touring" && guessPhase("Haze / Smoke") === "performances", "a first guess at each one's phase");
  ok(phasesFrom("Get-in, Rehearsals", "tech").join() === "get_in,rehearsals" && phasesFrom("Tech, show", "get_in").join() === "tech,performances" && phasesFrom("All", "get_in").length === 6 && phasesFrom(null, "tech").join() === "tech" && phasesFrom("Get-in, get-out", "tech").join() === "get_in,get_out", "the library's phases are all ticked when it's added to a show");
  ok(blankish("PM NAME") === null && blankish(" • x ") === null && blankish("Stage") === "Stage", "the template's own words count as blank");
  ok(blankish("• Hard hats\n• Hi-vis worn\nat all times\n\n• Briefing") === "• Hard hats\n• Hi-vis worn at all times\n• Briefing" && blankish("Line one\nLine two") === "Line one\nLine two", "one control measure a line: wrapped bullets joined back up");
  const c = cleanImported({ title: " ZZ ", hazards: [{ hazard: "Trip", likelihood: 9, severity: "3" }, { hazard: "" }], affected: { employees: true, bogus: true }, assessedAt: "1899-12-30" });
  ok(c.title === "ZZ" && c.hazards.length === 1 && c.hazards[0].likelihood === null && c.hazards[0].severity === 3 && c.affected.employees === true && !("bogus" in c.affected) && c.assessedAt === null, "what comes back from the page is checked before it's saved");
  ok(cleanImported({ title: "" }) === null && cleanImported("x") === null, "no title, nothing saved");
  ok(importProblems({ hazards: [] })[0] === "No hazards filled in" && importProblems({ hazards: [{ likelihood: null, severity: 3 }] }).length === 1, "missing scores are flagged");

  // ── Reading a workbook ──
  const wb = new ExcelJS.Workbook();
  const master = wb.addWorksheet("MASTER"); master.getCell("A1").value = "Show Name"; master.getCell("B1").value = "ZZ RI SHOW"; master.getCell("A2").value = "Venue Name"; master.getCell("B2").value = "VENUE";
  sheet(wb, "TEMPLATE", { title: "2.x - Template", location: "", desc: "", hazards: [{ hazard: "", controls: "• x" }], by: "PM NAME", position: "ROLE", date: new Date(Date.UTC(1899, 11, 30)) });
  sheet(wb, "97.1 ZZ", { title: "97.1 - ZZ RI Working with Electricity", location: "Stage / Auditorium", desc: "Cabling and power for the show", by: "[Production manager]", position: "Production Manager", date: new Date(Date.UTC(2026, 9, 1)),
    hazards: [{ hazard: "Electric shock", effects: "Burns, death", l: 4, s: 4, controls: "• PAT tested kit", further: "Monitor daily", rl: 2, rs: 4 }, { hazard: null, controls: "• RCDs on all temporary supplies" }, { hazard: "Trailing cables", effects: "Trips", l: 3, s: 3, controls: "• Cable ramps", rl: 1, rs: 3 }] });
  sheet(wb, "97.2 ZZ", { title: "97.2 - ZZ RI Get-in and fit-up", location: "Dock", desc: "Unloading trucks", by: "PM NAME", position: "ROLE", date: new Date(Date.UTC(1899, 11, 30)),
    hazards: [{ hazard: "Falling load", effects: "Crush", l: 3, s: 4, controls: "• Two on the tail-lift", rl: 1, rs: 4 }, { hazard: "Unscored", controls: "• Something" }] });
  sheet(wb, "97.3 EMPTY", { title: "97.3 - ZZ RI Nothing yet", location: "Stage", desc: "", hazards: [], by: "PM NAME", position: "ROLE", date: null });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const read = await readRaWorkbook(buf);
  const [e1, e2] = read.ras;
  ok(read.show === "ZZ RI SHOW" && read.venue === null && read.ras.length === 2, "two risk assessments found; the MASTER and TEMPLATE sheets left out");
  ok(read.skipped.length === 1 && read.skipped[0].reason === "No hazards filled in", "a sheet with no hazards is listed as left out");
  ok(e1.number === "97.1" && e1.title === "ZZ RI Working with Electricity" && e1.location === "Stage / Auditorium" && e1.description === "Cabling and power for the show", "title, number, location and description read");
  ok(e1.affected.employees === true && e1.affected.contractors === true && e1.affected.public === false && e1.affected.pregnant === false, "who is affected read from YES / NO");
  ok(e1.hazards.length === 2 && e1.hazards[0].likelihood === 4 && e1.hazards[0].severity === 4 && e1.hazards[0].revisedLikelihood === 2 && e1.hazards[0].effects === "Burns, death" && e1.hazards[0].furtherAction === "Monitor daily", "hazards with their scores before and after (formula results too)");
  ok(e1.hazards[0].controls.includes("PAT tested kit") && e1.hazards[0].controls.includes("RCDs on all temporary supplies"), "a carried-on row adds to the hazard above");
  ok(e1.assessedName === "[Production manager]" && e1.assessedPosition === "Production Manager" && e1.assessedAt?.startsWith("2026-10-01"), "who assessed it and when");
  ok(e2.assessedName === null && e2.assessedPosition === null && e2.assessedAt === null && e2.hazards[1].likelihood === null, "the template's PM NAME / ROLE and its 1899 date stay blank; no score made up");
  let threw = false; try { await readRaWorkbook(Buffer.from("not a workbook")); } catch { threw = true; }
  ok(threw, "something that isn't Excel is refused");

  // ── Part 2: what the AI reader sends back ──
  const ai = fromAiAnswer({ isRiskAssessment: true, note: "Pages 1–2 are a cover and contents", ras: [
    { pages: "3–4", number: "4.1", title: "ZZ RI Fight scenes", location: "PM NAME", description: "Stage combat in Act 2",
      affected: { employees: true, contractors: null, public: false, visitors: null, pregnant: null, young: null },
      hazards: [{ hazard: "Strikes landing", effects: "Bruising", likelihood: 3, severity: 7, controls: "• Fight call before each show\n• Fight captain", furtherAction: null, revisedLikelihood: 1, revisedSeverity: 3 }],
      assessedName: "PM NAME", assessedPosition: "Fight director", assessedDate: "2026-10-02" },
    { pages: null, number: null, title: "", location: null, description: null, affected: {}, hazards: [], assessedName: null, assessedPosition: null, assessedDate: "2 Oct" },
  ] });
  const r1 = ai.ras[0];
  ok(ai.ras.length === 1 && ai.note.startsWith("Pages 1–2"), "the reader's note is kept; an entry with no title is dropped");
  ok(r1.source === "PDF pages 3–4" && r1.number === "4.1" && r1.location === null && r1.assessedName === null && r1.assessedPosition === "Fight director" && r1.assessedAt?.startsWith("2026-10-02"), "pages shown as the source; placeholders stay blank");
  ok(r1.hazards[0].severity === null && r1.hazards[0].likelihood === 3 && r1.hazards[0].controls === "• Fight call before each show\n• Fight captain", "a score off the 1–5 scale is dropped, not changed; controls one a line");
  ok(r1.affected.employees === true && r1.affected.public === false && !("contractors" in r1.affected), "who is affected only where the PDF says");
  ok(fromAiAnswer({ isRiskAssessment: false, note: null, ras: [{ title: "X", hazards: [{ hazard: "Y" }] }] }).ras.length === 0 && fromAiAnswer("rubbish").ras.length === 0, "not a risk assessment, nothing comes in");
  ok(PDF_MAX_PAGES === 60, "PDFs up to 60 pages");
  // The API refuses a schema with more than 16 "or null" (union) fields or 24 optional ones (14 Dec: the live reader hit this)
  const walk = (n, acc = { unions: 0, optional: 0 }) => {
    if (!n || typeof n !== "object") return acc;
    if (Array.isArray(n.type) || n.anyOf) acc.unions++;
    if (n.properties) { acc.optional += Object.keys(n.properties).filter(k => !(n.required ?? []).includes(k)).length; for (const v of Object.values(n.properties)) walk(v, acc); }
    if (n.items) walk(n.items, acc);
    return acc;
  };
  const size = walk(AI_SCHEMA);
  ok(size.unions <= 16 && size.optional <= 24, `the reader's schema stays inside the API limits (${size.unions} union, ${size.optional} optional)`);
  const blanks = fromAiAnswer({ isRiskAssessment: true, note: "", ras: [{ pages: "", number: "", title: "ZZ RI Rigging", location: "", description: "",
    affected: { employees: "yes", contractors: "no", public: "not stated", visitors: "not stated", pregnant: "not stated", young: "not stated" },
    hazards: [{ hazard: "Falling objects", effects: "", likelihood: 0, severity: 4, controls: "Exclusion zone", furtherAction: "", revisedLikelihood: 0, revisedSeverity: 0 }],
    assessedName: "", assessedPosition: "", assessedDate: "" }] });
  const b1 = blanks.ras[0];
  ok(blanks.note === null && b1.source === "PDF" && b1.location === null && b1.assessedAt === null && b1.hazards[0].effects === null, "empty text from the reader stays blank");
  ok(b1.hazards[0].likelihood === null && b1.hazards[0].severity === 4 && b1.hazards[0].revisedSeverity === null, "a 0 score from the reader stays blank");
  ok(b1.affected.employees === true && b1.affected.contractors === false && !("public" in b1.affected), "yes / no / not stated for who is affected");

  const made = { prod: null };
  let sv;
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const up = (who, name, body, type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") => { const fd = new FormData(); fd.set("file", new File([body], name, { type })); return fetch(BASE + "/api/hs/ras/import/read", { method: "POST", body: fd, headers: { cookie: who.cookie } }); };

    ok((await up(f, "zz.xlsx", buf)).status === 403, "importing is for Hub staff");
    ok((await up(a, "zz.csv", Buffer.from("a,b"), "text/csv")).status === 400, "only .xlsx files");
    let r = await up(a, "ZZ RI RAMS.xlsx", buf);
    const rd = await json(r);
    ok(r.status === 200 && rd.ras.length === 2 && rd.ras[1].phase === "get_in" && rd.ras[0].phase === "performances" && rd.ras[1].problems.length === 1 && rd.fileName === "ZZ RI RAMS.xlsx", "the check screen gets what was read, a phase guess and any problems");

    // PDFs: refused before the AI reader is ever asked
    ok((await up(a, "zz.pdf", Buffer.from("hello"), "application/pdf")).status === 400, "a file called .pdf that isn't a PDF is refused");
    r = await up(a, "zz.pdf", Buffer.from("%PDF-1.4\nnot really a pdf"), "application/pdf");
    ok(r.status === 400 && (await json(r)).error.includes("doesn't open"), "a PDF that doesn't open is refused");
    const done = await db.hsImportRead.create({ data: { userId: admin.id, fileName: "ZZ RI Fight RA.pdf", status: "done", result: JSON.stringify(ai) } });
    const stale = await db.hsImportRead.create({ data: { userId: admin.id, fileName: "ZZ RI stuck.pdf", createdAt: new Date(Date.now() - 20 * 60_000) } });
    const failed = await db.hsImportRead.create({ data: { userId: admin.id, fileName: "ZZ RI bad.pdf", status: "failed", error: "Claude declined to process this document." } });
    const reading = await db.hsImportRead.create({ data: { userId: admin.id, fileName: "ZZ RI reading.pdf" } });
    const pr = await json(await a(`/api/hs/ras/import/read?readId=${done.id}`));
    ok(pr.status === "done" && pr.fromPdf === true && pr.fileName === "ZZ RI Fight RA.pdf" && pr.ras.length === 1 && pr.ras[0].phase === "rehearsals" && pr.ras[0].problems.length === 1 && pr.note.startsWith("Pages"), "a finished read comes back for the check screen, with a phase guess and problems");
    ok((await json(await a(`/api/hs/ras/import/read?readId=${reading.id}`))).status === "reading" && (await json(await a(`/api/hs/ras/import/read?readId=${stale.id}`))).status === "failed" && (await json(await a(`/api/hs/ras/import/read?readId=${failed.id}`))).error.includes("declined"), "still reading, stuck for 15 minutes (given up), or failed with why");
    ok((await m(`/api/hs/ras/import/read?readId=${done.id}`)).status === 404 && (await f(`/api/hs/ras/import/read?readId=${done.id}`)).status === 403, "only the person who started a read sees it");
    sv = await json(await send(a, "/api/hs/ras/import/save", { target: "register", companyId: (await db.hsCompany.findFirst({ where: { code: "PSG" } })).id, fileName: pr.fileName, ras: pr.ras }));
    const fromPdf = await db.hsRiskAssessment.findUnique({ where: { id: sv.results[0].id }, include: { hazards: true } });
    ok(sv.added === 1 && fromPdf.importedFrom === "ZZ RI Fight RA.pdf › PDF pages 3–4" && fromPdf.status === "draft" && fromPdf.hazards[0].severity === 0, "what was read from a PDF is saved the same way, as a draft with the missing score left to fill in");

    // To the register
    const psg = await db.hsCompany.findFirst({ where: { code: "PSG" } });
    ok((await send(m, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, fileName: "ZZ RI RAMS.xlsx", ras: rd.ras })).status === 403, "only admins and the H&S leads import to the register");
    ok((await send(a, "/api/hs/ras/import/save", { target: "nowhere", ras: rd.ras })).status === 400 && (await send(a, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, ras: [] })).status === 400, "where they go and what's ticked are checked");
    r = await send(a, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, fileName: "ZZ RI RAMS.xlsx", ras: rd.ras });
    sv = await json(r);
    ok(r.status === 200 && sv.added === 2, "both added to the register");
    const reg1 = await db.hsRiskAssessment.findUnique({ where: { id: sv.results[0].id }, include: { hazards: { orderBy: { sortOrder: "asc" } } } });
    const reg2 = await db.hsRiskAssessment.findUnique({ where: { id: sv.results[1].id } });
    ok(reg1.ref === "PSG 97.01" && reg1.status === "current" && reg1.assessedName === "[Production manager]" && reg1.counterAt === null && reg1.reviewDue?.getUTCFullYear() === 2027 && reg1.importedFrom === "ZZ RI RAMS.xlsx › 97.1 ZZ", "the signed one is in force with the file's number, waiting for a countersign");
    ok(reg1.hazards.length === 2 && reg1.hazards[0].effects === "Burns, death" && reg1.packId === null && !reg1.library && JSON.parse(reg1.affected).employees === true, "with its hazards and who is affected");
    ok(reg2.ref === "PSG 97.02" && reg2.status === "draft" && reg2.assessedName === null, "the unsigned one is a draft");
    sv = await json(await send(a, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, fileName: "ZZ RI RAMS.xlsx", ras: rd.ras }));
    ok(sv.added === 0 && sv.results.every(x => !x.ok && x.note.includes("already")), "importing the same workbook again changes nothing");

    // To the library
    ok((await send(m, "/api/hs/ras/import/save", { target: "library", ras: rd.ras })).status === 403, "only admins and the H&S leads add to the library");
    sv = await json(await send(a, "/api/hs/ras/import/save", { target: "library", fileName: "ZZ RI RAMS.xlsx", ras: [{ ...rd.ras[1], phase: "get_out" }] }));
    const lib = await db.hsRiskAssessment.findUnique({ where: { id: sv.results[0].id } });
    ok(sv.added === 1 && lib.library && lib.ref.startsWith("LIB ") && lib.libraryPhases === "Get-out" && lib.status === "draft", "into the library as a draft, with the phase picked");

    // To a show's pack
    made.prod = await db.production.create({ data: { name: "ZZ RI Show", type: "play" } });
    await db.productionTeam.create({ data: { productionId: made.prod.id, userId: member.id } });
    const { id: packId } = await json(await send(m, "/api/hs/show-packs", { productionId: made.prod.id }));
    ok((await send(f, "/api/hs/ras/import/save", { target: "pack", packId, ras: rd.ras })).status === 403, "a freelancer can't import into a pack");
    r = await send(m, "/api/hs/ras/import/save", { target: "pack", packId, fileName: "ZZ RI RAMS.xlsx", ras: [{ ...rd.ras[0], phase: "tech" }, { ...rd.ras[1], phase: "bogus" }] });
    sv = await json(r);
    const inPack = await db.hsRiskAssessment.findMany({ where: { packId }, orderBy: { ref: "asc" } });
    ok(r.status === 200 && sv.added === 2 && inPack.length === 2, "the show's team imports into its pack");
    ok(inPack.some(x => x.ref === `SP${packId} 3.01` && x.phase === "tech") && inPack.some(x => x.ref === `SP${packId} 1.01` && x.phase === "get_in") && inPack.every(x => x.status === "draft" && x.assessedName === null), "in the phase picked (or the guess), as drafts with show refs");
    ok((await json(await send(m, "/api/hs/ras/import/save", { target: "pack", packId, ras: rd.ras }))).added === 0, "not twice");
    const d = await json(await m(`/api/productions/${made.prod.id}/hs-pack`));
    ok(d.counts?.ras === 2, "the pack shows them");

    // Several library RAs ticked and copied in at once (11 Dec)
    const libA = await db.hsRiskAssessment.create({ data: { companyId: psg.id, library: true, libraryPhases: "Tech, show", ref: "LIB 96.01", title: "ZZ RI Lib haze", status: "current", hazards: { create: [{ sortOrder: 1, hazard: "Haze", likelihood: 3, severity: 3 }] } } });
    const libB = await db.hsRiskAssessment.create({ data: { companyId: psg.id, library: true, ref: "LIB 96.02", title: "ZZ RI Lib ladders", status: "draft", hazards: { create: [{ sortOrder: 1, hazard: "Falls", likelihood: 3, severity: 4 }] } } });
    ok((await send(m, `/api/hs/show-packs/${packId}/ras`, { items: [] })).status === 400 && (await send(m, `/api/hs/show-packs/${packId}/ras`, { items: [{ libraryId: libA.id, phase: "nope" }] })).status === 400, "ticked ones need a phase each");
    r = await send(m, `/api/hs/show-packs/${packId}/ras`, { items: [{ libraryId: libA.id, phase: "tech" }, { libraryId: libB.id, phase: "get_out" }, { libraryId: libB.id, phase: "get_in" }] });
    const many = await json(r);
    const copies = await db.hsRiskAssessment.findMany({ where: { id: { in: many.ids ?? [] } } });
    ok(r.status === 201 && many.added === 3 && copies.filter(x => x.fromLibraryId === libB.id).map(x => x.phase).sort().join() === "get_in,get_out" && copies.some(x => x.fromLibraryId === libA.id && x.phase === "tech" && x.ref === `SP${packId} 3.02`) && copies.some(x => x.fromLibraryId === libB.id && x.phase === "get_out" && x.status === "draft"), "two library RAs copied in at once, one of them into two phases");
    // Signed and in date in the library: goes in signed; review due: goes in as a draft (11 Dec)
    const future = new Date(Date.now() + 200 * 864e5), past = new Date(Date.now() - 864e5);
    const signedBits = { status: "current", assessedName: "[Assessor]", assessedPosition: "Production manager", assessedAt: new Date(), counterName: "[Director]", counterSignature: "data:image/png;base64,AA==", counterAt: new Date() };
    const libC = await db.hsRiskAssessment.create({ data: { companyId: psg.id, library: true, ref: "LIB 96.03", title: "ZZ RI Lib signed", location: "Stage", reviewDue: future, ...signedBits, hazards: { create: [{ sortOrder: 1, hazard: "Trips", likelihood: 2, severity: 2 }] } } });
    const libD = await db.hsRiskAssessment.create({ data: { companyId: psg.id, library: true, ref: "LIB 96.04", title: "ZZ RI Lib review due", reviewDue: past, ...signedBits, hazards: { create: [{ sortOrder: 1, hazard: "Trips", likelihood: 2, severity: 2 }] } } });
    r = await send(m, `/api/hs/show-packs/${packId}/ras`, { items: [{ libraryId: libC.id, phase: "performances" }, { libraryId: libD.id, phase: "performances" }] });
    const sd = await db.hsRiskAssessment.findMany({ where: { id: { in: (await json(r)).ids ?? [] } } });
    const cC = sd.find(x => x.fromLibraryId === libC.id), cD = sd.find(x => x.fromLibraryId === libD.id);
    ok(cC?.status === "current" && cC.counterName === "[Director]" && cC.counterAt && cC.assessedName === "[Assessor]" && cC.location === "Stage" && +cC.reviewDue === +future, "a library RA signed and in date goes into the show signed, with its review date");
    ok(cD?.status === "draft" && cD.counterAt === null && cD.assessedName === null, "one past its review date goes in as a draft");
    const d2 = await json(await m(`/api/productions/${made.prod.id}/hs-pack`));
    ok(d2.library.find(l => l.id === libA.id)?.inPack === true && d2.counts.ras === 7 && d2.library.find(l => l.id === libC.id)?.inDate === true && d2.library.find(l => l.id === libD.id)?.inDate === false, "the library list marks them as already in this show");

    // The show's logo goes on its H&S exports (11 Dec)
    await db.production.update({ where: { id: made.prod.id }, data: { logoUrl: "/production-logos/zz-ri.png" } });
    const ex = await json(await m(`/api/hs/show-packs/${packId}/export?venue=all`));
    ok(ex.showLogoUrl === "/production-logos/zz-ri.png" && ex.ras[0]?.showLogoUrl === "/production-logos/zz-ri.png", "the whole pack and each show RA carry the show's logo for the PDF");

    // Where rehearsals are (11 Dec): on the pack and its export
    ok((await m(`/api/hs/show-packs/${packId}`, { method: "PATCH", body: JSON.stringify({ rehearsalRoom: "  [Rehearsal studio], [Street], [Town]  " }) })).status === 200, "the show's team says where the rehearsal room is");
    const rr = await json(await m(`/api/productions/${made.prod.id}/hs-pack`)), rx = await json(await m(`/api/hs/show-packs/${packId}/export?venue=all`));
    ok(rr.pack.rehearsalRoom === "[Rehearsal studio], [Street], [Town]" && rx.pack.rehearsalRoom === "[Rehearsal studio], [Street], [Town]", "it's on the pack and in its export");

    // The library of method statements (11 Dec): written once, ticked into shows
    ok((await send(m, "/api/hs/ms-library", { title: "ZZ RI MS nope" })).status === 403, "only admins and H&S leads add to the MS library");
    r = await send(a, "/api/hs/ms-library", { title: "ZZ RI MS Get-in", phases: "Get-in", steps: [{ title: "Unload", detail: "Tail-lift, two people", who: "Crew chief" }, { title: "", detail: "", who: "" }], ppe: "Boots, gloves" });
    const msLib = await json(r);
    ok(r.status === 201 && msLib.id > 0, "an admin adds one");
    ok((await a(`/api/hs/ms-library/${msLib.id}`, { method: "PUT", body: JSON.stringify({ title: "ZZ RI MS Get-in and fit-up", phases: "Get-in", steps: [{ title: "Unload", detail: "Tail-lift", who: "Crew chief" }, { title: "Fit-up", detail: "Flats then trucks", who: "Production carpenter" }], ppe: "Boots, gloves" }) })).status === 200, "and changes it");
    // Its own sign-off (11 Dec): written by an admin or H&S lead, countersigned by a director
    const sig = "data:image/png;base64,iVBORw0KGgo=";
    ok((await send(m, `/api/hs/ms-library/${msLib.id}/sign`, { step: "written" })).status === 403, "a member can't mark a library MS written");
    ok((await send(a, `/api/hs/ms-library/${msLib.id}/sign`, { step: "countersign", signature: sig })).status === 409, "it's written before it's countersigned");
    ok((await send(a, `/api/hs/ms-library/${msLib.id}/sign`, { step: "written" })).status === 200, "an admin marks it written");
    ok((await send(a, `/api/hs/ms-library/${msLib.id}/sign`, { step: "countersign" })).status === 400, "countersigning needs a signature");
    ok((await send(a, `/api/hs/ms-library/${msLib.id}/sign`, { step: "countersign", signature: sig })).status === 200, "a director countersigns it");
    const libRow = await db.hsMsLibrary.findUnique({ where: { id: msLib.id } });
    ok(libRow.counterAt && libRow.reviewDue && libRow.reviewDue > new Date(Date.now() + 300 * 864e5), "with a review a year on");
    const mlist = await json(await m("/api/hs/ms-library"));
    ok(mlist.edit === false && mlist.library.some(l => l.id === msLib.id && l.steps === 2 && l.status === "signed"), "staff see the library (blank steps dropped, signed), read-only");
    ok((await m(`/api/hs/ms-library/${msLib.id}`, { method: "PUT", body: JSON.stringify({ title: "x" }) })).status === 403, "and can't change it");
    const msLib2 = await db.hsMsLibrary.create({ data: { title: "ZZ RI MS Get-out", steps: "[]" } });
    ok((await send(m, `/api/hs/show-packs/${packId}/methods`, { libraryIds: [] })).status === 400, "ticking none is refused");
    r = await send(m, `/api/hs/show-packs/${packId}/methods`, { libraryIds: [msLib.id, msLib2.id] });
    const msCopy = await json(r);
    const msRows = await db.hsMethodStatement.findMany({ where: { id: { in: msCopy.ids ?? [] } }, orderBy: { number: "asc" } });
    ok(r.status === 201 && msCopy.added === 2 && msRows[0].fromLibraryId === msLib.id && msRows[0].title === "ZZ RI MS Get-in and fit-up" && JSON.parse(msRows[0].steps).length === 2 && msRows[0].ppe === "Boots, gloves" && msRows[0].raIds === "[]" && msRows[1].number === msRows[0].number + 1, "the show's team ticks two and they're copied in, numbered on");
    ok(msRows[0].counterAt && msRows[0].counterName === libRow.counterName && msRows[0].reviewedAt && msRows[0].writtenAt && !msRows[1].writtenAt && !msRows[1].counterAt, "the signed one goes in signed; the unsigned one as a draft");
    const d3 = await json(await m(`/api/productions/${made.prod.id}/hs-pack`));
    ok(d3.msLibrary.find(l => l.id === msLib.id)?.inPack === true && d3.methods.length === 2, "the pack's library list marks them as already in this show");
    ok(d3.methods.find(x => x.id === msRows[0].id)?.status === "signed" && !d3.problems.some(p => p.includes("ZZ RI MS Get-in")) && d3.problems.some(p => p.includes("ZZ RI MS Get-out")), "the pack counts the signed one as done; the draft still needs finishing");
    ok(d3.methods.find(x => x.id === msRows[0].id)?.phases.join() === "get_in" && d3.methods.find(x => x.id === msRows[1].id)?.phases.length === 0, "each method statement says which phases it's for (from its library original or linked RAs), for exporting by phase");
    ok((await a(`/api/hs/ms-library/${msLib.id}`, { method: "PUT", body: JSON.stringify({ title: "ZZ RI MS Get-in and fit-up", steps: [{ title: "Unload", detail: "", who: "Crew chief" }], ppe: "Boots" }) })).status === 200 && (await db.hsMsLibrary.findUnique({ where: { id: msLib.id } })).counterAt === null, "changing the library MS takes its sign-off off");
    ok((await send(m, `/api/hs/method-statements/${msRows[1].id}/to-library`, {})).status === 403, "only admins and H&S leads save a show's MS to the library");
    r = await send(a, `/api/hs/method-statements/${msRows[0].id}/to-library`, {});
    const back = await db.hsMsLibrary.findUnique({ where: { id: (await json(r)).id ?? 0 } });
    ok(r.status === 201 && back?.title === "ZZ RI MS Get-in and fit-up" && JSON.parse(back.steps).length === 2, "an admin saves a show's method statement to the library");
    ok((await a(`/api/hs/ms-library/${msLib.id}`, { method: "DELETE" })).status === 200 && (await m(`/api/hs/ms-library/${msLib.id}`)).status === 404 && (await db.hsMethodStatement.count({ where: { fromLibraryId: msLib.id } })) === 1, "taking it out of the library leaves the show's copy");
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    await db.hsRiskAssessment.deleteMany({ where: { title: { startsWith: "ZZ RI" } } }).catch(() => {});
    await db.hsImportRead.deleteMany({ where: { fileName: { startsWith: "ZZ RI" } } }).catch(() => {});
    await db.hsMsLibrary.deleteMany({ where: { title: { startsWith: "ZZ RI" } } }).catch(() => {});
  }
});
