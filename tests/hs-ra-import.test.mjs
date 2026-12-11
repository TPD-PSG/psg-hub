import ExcelJS from "exceljs";
import { BASE, run } from "./lib.mjs";
import { blankish, cleanImported, guessPhase, importProblems, refFromNumber, splitNumber } from "../lib/hsRaImportCore.ts";
import { readRaWorkbook } from "../lib/hsRaXlsx.ts";

// Group H&S import (11 Dec 2026): risk assessments from PSG's Excel RAMS workbook, one sheet each, to the
// register, a show's H&S pack or the library of show RAs. The workbook is built here in PSG's layout.
// Own test data ("ZZ RI"), removed at the end.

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

  const made = { prod: null };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const up = (who, name, body, type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") => { const fd = new FormData(); fd.set("file", new File([body], name, { type })); return fetch(BASE + "/api/hs/ras/import/read", { method: "POST", body: fd, headers: { cookie: who.cookie } }); };

    ok((await up(f, "zz.xlsx", buf)).status === 403, "importing is for Hub staff");
    ok((await up(a, "zz.csv", Buffer.from("a,b"), "text/csv")).status === 400, "only .xlsx files");
    let r = await up(a, "ZZ RI RAMS.xlsx", buf);
    const rd = await json(r);
    ok(r.status === 200 && rd.ras.length === 2 && rd.ras[1].phase === "get_in" && rd.ras[0].phase === "performances" && rd.ras[1].problems.length === 1 && rd.fileName === "ZZ RI RAMS.xlsx", "the check screen gets what was read, a phase guess and any problems");

    // To the register
    const psg = await db.hsCompany.findFirst({ where: { code: "PSG" } });
    ok((await send(m, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, fileName: "ZZ RI RAMS.xlsx", ras: rd.ras })).status === 403, "only admins and the H&S leads import to the register");
    ok((await send(a, "/api/hs/ras/import/save", { target: "nowhere", ras: rd.ras })).status === 400 && (await send(a, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, ras: [] })).status === 400, "where they go and what's ticked are checked");
    r = await send(a, "/api/hs/ras/import/save", { target: "register", companyId: psg.id, fileName: "ZZ RI RAMS.xlsx", ras: rd.ras });
    let sv = await json(r);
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
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    await db.hsRiskAssessment.deleteMany({ where: { title: { startsWith: "ZZ RI" } } }).catch(() => {});
  }
});
