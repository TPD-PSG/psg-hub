import { run } from "./lib.mjs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
const ExcelJS = require("exceljs");

// Finance › Projections, stage 1 (12 Dec 2026): a projections workbook read and matched to Sage codes by
// line name (never the workbook's old codes), saved as versions, with access for admins and the
// Projections tick only, and pay shown only with See salaries. ZZ Example data throughout.
const D = s => new Date(`${s}T00:00:00Z`);

async function exampleWorkbook() {
  const wb = new ExcelJS.Workbook();
  const cf = wb.addWorksheet("Cashflow 31-03-27");
  const put = (ref, v) => { cf.getCell(ref).value = v; };
  put("A1", "ZZ EXAMPLE PROJECTIONS LTD"); put("A3", "CASHFLOW FORECAST"); put("A4", "YE 31 MARCH 2027");
  put("D2", "Prod Mgmt"); put("H2", "ZZ Show P1");
  put("D5", "Note"); put("F6", "WC");
  ["2026-03-30", "2026-04-06", "2026-04-13", "2026-04-20"].forEach((d, i) => { cf.getRow(6).getCell(7 + i).value = D(d); });
  const line = (r, a, b, vals) => { if (a != null) put(`A${r}`, a); if (b != null) put(`B${r}`, b); vals.forEach((v, i) => { cf.getRow(r).getCell(7 + i).value = v; }); };
  put("A8", "RECEIPTS");
  line(9, 4100, "Production Management", [0, 1200, 0, 600]);
  line(10, 4400, "Equipment Rental Income", [300, 300, 300, 300]);
  put("B11", "OTHER RECEIPTS");
  line(12, null, "Bank loan", [0, 0, 5000, 0]);
  line(13, "TOTAL RECEIPTS", null, [300, 1500, 5300, 900]);
  put("A14", "PAYMENTS");
  put("B15", "INVESTMENTS");
  line(16, null, "Vehicle Purchases", [0, 0, 0, 9000]);
  put("B17", "OPERATIONAL COSTS");
  line(18, null, "Staff wages", [0, 0, 0, 2500]);
  line(19, null, "ZZ Mystery cost", [10, 10, 10, 10]);
  line(20, null, "Bank charges", [{ formula: "10*2", result: 20 }, 20, 20, 20]);
  line(21, "TOTAL PAYMENTS", null, [30, 30, 30, 11530]);
  put("A22", "Cashflow surplus/(deficit)");
  const st = wb.addWorksheet("Staff Salaries");
  st.getCell("P1").value = "04 - APRIL";
  const head = ["Position", "Employee Name", "Employing Company", "Office", "Base Salary", null, "NIC", null, "Pension"];
  head.forEach((h, i) => { if (h) st.getRow(2).getCell(i + 1).value = h; });
  for (let m = 0; m < 12; m++) ["Wages", "NIC", "Pension"].forEach((h, k) => { st.getRow(2).getCell(16 + m * 3 + k).value = h; });
  const staffRow = (r, role, salary, nic, months) => {
    [role, "ZZ Example Person", "ZZ Example Projections Ltd", "Stoke on Trent", salary, null, nic].forEach((v, i) => { if (v != null) st.getRow(r).getCell(i + 1).value = v; });
    months.forEach(m => { st.getRow(r).getCell(16 + m * 3).value = Math.round(salary / 12); });
  };
  staffRow(3, "ZZ Example Manager", 31234, Math.round((31234 - 9100) * 0.138 * 100) / 100, [0, 1]);
  staffRow(4, "ZZ Example Planned Hire", 27777, 3500, []);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export default () => run("projections", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const made = { entities: [], keysBefore: new Map(), keys: [] };
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const C = await import("../lib/projectionsCore.ts");
    const { PSG_NOMINALS } = await import("../lib/nominalCore.ts");
    const X = await import("../lib/projectionsXlsx.ts");
    const buf = await exampleWorkbook();
    const w = C.readWorkbook(await X.workbookGrids(buf));
    ok(!("error" in w) && w.weeks === 4 && w.firstWeek === "2026-03-30" && w.yearEnd === "2027-03-31", "reads the four weeks and the year end from the Cashflow tab");
    ok(w.company === "ZZ EXAMPLE PROJECTIONS LTD" && w.notes.length === 1 && w.notes[0].label === "Prod Mgmt" && w.notes[0].week === 1, "the company name and show notes on their week");
    const by = l => w.lines.find(x => x.label === l);
    ok(w.lines.length === 7 && !w.lines.some(l => /TOTAL|surplus/i.test(l.label)), "lines only, no totals or the surplus row");
    ok(by("Production Management").section === "income" && by("Production Management").workbookCode === "4100" && by("Production Management").total === 1800, "income lines keep the workbook's code and add up");
    ok(by("Bank loan").section === "other_in" && by("Vehicle Purchases").section === "investment" && by("Staff wages").section === "overhead" && by("Staff wages").dir === "out", "each line in its section, money in or out");
    ok(by("Bank charges").amounts[0] === 20, "a formula counts as the figure Excel saved");
    ok(w.staff.length === 2 && w.staff[0].months.filter(Boolean).length === 2 && w.staff[0].months[0] && !w.staff[0].months[2] && w.staff[1].months.every(m => !m), "staff rows with the months they're paid (April first)");
    ok(C.oldNiRate(w.staff[0]) && !C.oldNiRate(w.staff[1]), "spots NI worked out on the rule before April 2025");
    ok(C.readWorkbook([{ name: "Sheet1", grid: [["x"]] }]).error?.includes("Cashflow"), "a workbook without a Cashflow tab is turned away");

    const none = new Map();
    const pm = C.suggestCode({ section: "income", label: "Production Management" }, PSG_NOMINALS, none);
    ok(pm.code === "4000" && pm.how === "name", "Production Management goes on Sage 4000 by name, not the workbook's 4100");
    ok(C.suggestCode({ section: "income", label: "Equipment Rental Income" }, PSG_NOMINALS, none).code === "4051", "rental income on 4051 Rentals");
    ok(C.suggestCode({ section: "investment", label: "Vehicle Purchases" }, PSG_NOMINALS, none).code === "0050", "a vehicle purchase on 0050 Motor Vehicles");
    ok(C.suggestCode({ section: "overhead", label: "ZZ Mystery cost" }, PSG_NOMINALS, none).how === "none", "a line with no good match has no suggestion");
    ok(C.suggestCode({ section: "overhead", label: "Sage HR" }, PSG_NOMINALS, none).how === "guess", "a sensible guess is marked to check");
    ok(C.suggestCode({ section: "overhead", label: "Staff wages" }, PSG_NOMINALS, new Map([["overhead:staff wages", "7004"]])).how === "remembered", "Finance's last choice wins");
    ok(C.suggestCode({ section: "overhead", label: "Staff wages" }, PSG_NOMINALS, new Map([["overhead:staff wages", "9999x"]])).code === "7003", "a remembered code no longer on the list is ignored");
    ok(!C.codeFits("income", "7100") && C.codeFits("overhead", "7100") && C.codeFits("investment", "0050") && !C.codeFits("investment", "7100"), "codes must suit the section");
    ok(C.vatFor("overhead", "8205") && !C.vatFor("overhead", "7003") && !C.vatFor("tax", "2202") && !C.vatFor("overhead", "7901"), "wages, tax and bank charges carry no VAT");
    ok(C.versionLabelOf("ZZ Example Projections 31-03-27 V8.xlsx") === "V8" && C.versionLabelOf("plain.xlsx") === null, "the version from the file name");
    ok(C.guessCompany("THE ZZ EXAMPLE CO LIMITED", [{ id: 1, name: "ZZ Example Co", shortName: null }, { id: 2, name: "Other", shortName: null }]) === 1, "the company found by name, ignoring The and Limited");
    ok(C.defaultPart("4051", 1, [{ id: 1, name: "ZZ Example" }, { id: 2, name: "ZZ Rental/Crew" }]) === 2 && C.defaultPart("4000", 1, [{ id: 1, name: "ZZ Example" }, { id: 2, name: "ZZ Rental/Crew" }]) === 1, "rentals income to Rental/Crew, the rest to the company");

    // ── Set up: a company sharing its bank with a Rental/Crew part ─────────
    const holder = await db.entity.create({ data: { name: "ZZ Example Projections Ltd" } });
    const rental = await db.entity.create({ data: { name: "ZZ Example Rental/Crew", bankWithId: holder.id } });
    made.entities.push(rental.id, holder.id);
    const testKeys = w.lines.map(l => C.matchKey(l.section, l.label));
    for (const r of await db.projectionCodeMatch.findMany({ where: { key: { in: testKeys } } })) made.keysBefore.set(r.key, r.nominalCode);
    made.keys = testKeys;

    // ── Access ───────────────────────────────────────────────────────────────
    const a = await login(admin.email), f = await login(free.email);
    const file = buf.toString("base64");
    const imp = (who, body) => who("/api/finance/projections/import", { method: "POST", body: JSON.stringify({ file, fileName: "ZZ Example Projections 31-03-27 V3.xlsx", ...body }) });
    ok((await f("/api/finance/projections")).status === 403, "freelancers can't see projections");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false }) } });
    const fin = await login(member.email);
    ok((await fin("/api/finance/projections")).status === 403 && (await imp(fin, {})).status === 403, "Finance staff without the Projections tick can't");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, projections: true, financeViewOnly: true }) } });
    const view = await login(member.email);
    ok((await view("/api/finance/projections")).status === 200 && (await imp(view, {})).status === 403, "Finance view-only with the tick can look but not import");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, projections: true }) } });
    const pj = await login(member.email);
    ok((await pj("/api/finance/projections")).status === 200, "Finance staff with the Projections tick can");

    // ── Preview ──────────────────────────────────────────────────────────────
    let r = await imp(a, {});
    const pv = await json(r);
    ok(r.status === 200 && pv.entityId === holder.id && pv.parts.length === 2 && pv.label === "V3" && pv.lines.length === 7, "the preview finds the company by name, its parts, and the version from the file name");
    const pl = l => pv.lines.find(x => x.label === l);
    ok(pl("Production Management").code === "4000" && pl("Equipment Rental Income").part === rental.id && pl("Production Management").part === holder.id, "codes suggested and rental income put on Rental/Crew");
    ok(pv.staff.count === 2 && pv.staff.oldRate === 1 && !JSON.stringify(pv).includes("31234"), "staff counted, old NI spotted, and no pay sent back");
    ok((await imp(a, { file: Buffer.from("not a workbook").toString("base64") })).status === 400, "a file that isn't a workbook is turned away");

    // ── Import ───────────────────────────────────────────────────────────────
    r = await imp(a, { apply: true });
    ok(r.status === 400 && (await json(r)).error.includes("ZZ Mystery cost"), "can't import while a line has no Sage code");
    const mystery = String(pl("ZZ Mystery cost").row), wages = String(pl("Staff wages").row);
    r = await imp(pj, { apply: true, choices: { [mystery]: "skip", [wages]: "7004" } });
    const done = await json(r);
    ok(r.status === 200 && done.label === "V3" && done.lines === 6 && done.staff === 2, "imports with the unknown line left out");
    const v1 = await db.projectionVersion.findUnique({ where: { id: done.versionId }, include: { lines: true, staff: true, projection: true } });
    ok(v1.projection.entityId === holder.id && v1.projection.yearEnd.toISOString().startsWith("2027-03-31") && v1.number === 1 && v1.weeks === 4, "saved under the company and year as version 1");
    const vl = n => v1.lines.find(l => l.name === n);
    ok(vl("Production Management").nominalCode === "4000" && vl("Staff wages").nominalCode === "7004" && !v1.lines.some(l => l.name === "ZZ Mystery cost"), "each line saved on its Sage code, with Finance's choice");
    ok(JSON.parse(vl("Bank charges").amounts).join() === "20,20,20,20" && vl("Equipment Rental Income").partEntityId === rental.id && vl("Staff wages").vat === false && vl("Production Management").vat === true, "weekly amounts, part and VAT kept");
    ok(v1.staff.length === 2 && v1.staff[0].salary === 31234 && JSON.parse(v1.staff[0].months).filter(Boolean).length === 2 && v1.staff[0].entityId === holder.id, "the staff plan saved with its company");

    // remembered next time
    r = await imp(a, {});
    ok((await json(r)).lines.find(x => x.label === "Staff wages").suggestion.how === "remembered", "Finance's choice is remembered for the next import");

    // ── Seeing a version ─────────────────────────────────────────────────────
    let g = await json(await pj(`/api/finance/projections/versions/${done.versionId}`));
    ok(g.lines?.length === 6 && g.weeks.length === 4 && g.lines.find(l => l.name === "Production Management").total === 1800 && g.lines[0].nominalName, "a version shows its lines, codes and totals");
    ok(g.staff.length === 2 && g.staff.every(s => s.salary === null) && !g.seeSalaries, "without See salaries, pay is hidden");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, projections: true, seeSalaries: true }) } });
    const sal = await login(member.email);
    g = await json(await sal(`/api/finance/projections/versions/${done.versionId}`));
    ok(g.staff[0].salary === 31234, "with See salaries, pay shows");
    g = await json(await a(`/api/finance/projections/versions/${done.versionId}`));
    ok(g.staff[0].salary === 31234, "admins see pay");
    ok((await f(`/api/finance/projections/versions/${done.versionId}`)).status === 403, "freelancers can't open a version");

    // ── A second import is the next version ──────────────────────────────────
    r = await imp(a, { apply: true, choices: { [mystery]: "skip" } });
    const done2 = await json(r);
    ok(r.status === 200 && done2.label === "V3 (2)", "importing again makes the next version, with its label kept apart");
    const list = await json(await a("/api/finance/projections"));
    const mine = list.projections.find(p => p.entityId === holder.id);
    ok(mine?.versions.length === 2 && mine.versions[0].id === done2.versionId && list.companies.some(c => c.id === holder.id && c.parts.length === 2), "the list has both versions, newest first, under the company");
    ok(!list.companies.some(c => c.id === rental.id), "a part that shares the company's bank isn't listed as its own company");

    // ── Delete ───────────────────────────────────────────────────────────────
    ok((await view(`/api/finance/projections/versions/${done2.versionId}`, { method: "DELETE" })).status === 403, "view-only can't delete");
    ok((await a(`/api/finance/projections/versions/${done2.versionId}`, { method: "DELETE" })).status === 200 && (await db.projectionVersion.count({ where: { id: done2.versionId } })) === 0, "a version can be deleted");
    await a(`/api/finance/projections/versions/${done.versionId}`, { method: "DELETE" });
    ok((await db.projection.count({ where: { entityId: holder.id } })) === 0, "deleting the last version removes the year's projection");
  } finally {
    await db.projection.deleteMany({ where: { entityId: { in: made.entities } } }).catch(() => {});
    // put the remembered codes back as they were
    await db.projectionCodeMatch.deleteMany({ where: { key: { in: made.keys.filter(k => !made.keysBefore.has(k)) } } }).catch(() => {});
    for (const [key, nominalCode] of made.keysBefore) await db.projectionCodeMatch.update({ where: { key }, data: { nominalCode } }).catch(() => {});
    for (const id of made.entities) await db.entity.delete({ where: { id } }).catch(() => {});
  }
});
