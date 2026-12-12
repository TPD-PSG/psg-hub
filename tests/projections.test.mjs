import { run } from "./lib.mjs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
const ExcelJS = require("exceljs");

// Finance › Projections, stage 1 (12 Dec 2026) and stage 2 (13 Dec 2026, the weekly cash grid): a projections workbook read and matched to Sage codes by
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

    // ── Stage 2: the weekly cash rules, on their own ─────────────────────────
    const K = await import("../lib/projectionsCash.ts");
    ok(K.vatDue("2026-06-30") === "2026-08-07" && K.vatDue("2026-03-31") === "2026-05-07" && K.vatDue("2026-12-31") === "2027-02-07", "VAT is due a month and 7 days after the quarter ends");
    ok(K.quarterEnd("2026-04-06", 3) === "2026-06-30" && K.quarterEnd("2026-04-06", 1) === "2026-04-30" && K.quarterEnd("2026-12-28", 2) === "2027-02-28", "the VAT quarter a week falls in, for each set of quarters");
    const yr = K.weekDates("2026-03-30", 53);
    const monthly = K.repeatAmounts({ amount: 100, every: "month", from: 0, to: null }, yr);
    ok(monthly.filter(Boolean).length === 13 && monthly[0] === 100 && monthly[4] === 100 && !monthly[1] && !monthly[5], "monthly lands in the week with the 1st (53 weeks hold two 1 Aprils)");
    ok(yr.filter((_, i) => K.repeatAmounts({ amount: 1, every: "quarter", from: 1, to: null }, yr)[i]).join() === "2026-04-27,2026-07-27,2026-10-26,2027-02-01", "quarterly is every third month from the start (1 Feb 2027 is a Monday)");
    ok(K.repeatAmounts({ amount: 5, every: "week", from: 2, to: 4 }, yr).filter(Boolean).length === 3 && K.repeatAmounts({ amount: 9, every: "year", from: 7, to: null }, yr)[7] === 9, "weekly between two weeks, and once");
    const ln = (id, section, dir, extra = {}) => ({ id, section, dir, nominalCode: "4000", vat: true, rule: "typed", ruleData: null, amounts: Array(53).fill(0), ...extra });
    const sales = ln(1, "income", "in", { amounts: [0, 1200, ...Array(51).fill(0)] });
    const crew = ln(2, "cost_of_sales", "out", { nominalCode: "5000", vat: false, rule: "percent", ruleData: JSON.stringify({ of: [1], pct: 94, exVat: true }) });
    const typedVat = ln(3, "tax", "out", { nominalCode: "2202", vat: false, amounts: [0, 0, 999, ...Array(50).fill(0)] });
    const loopA = ln(4, "overhead", "out", { rule: "percent", ruleData: JSON.stringify({ of: [5], pct: 50, exVat: false }) });
    const loopB = ln(5, "overhead", "out", { rule: "percent", ruleData: JSON.stringify({ of: [4], pct: 50, exVat: false }) });
    const am = K.lineAmounts([sales, crew, loopA, loopB], yr);
    ok(am.get(2)[1] === 940, "a percentage line: income ÷ 1.2 × 94%");
    ok(am.get(4).every(x => x === 0) && am.get(5).every(x => x === 0), "two lines worked out from each other count as £0, not a crash");
    const g1 = K.cashGrid({ firstWeek: "2026-03-30", weeks: 53, openingBalance: 10000, openingVat: 600, vatWorked: true, vatStagger: 3 }, [sales, crew, typedVat]);
    ok(g1.vat.amounts[5] === 600 && g1.vat.amounts[18] === 200 && g1.vat.total === 800, "VAT owed at the start paid 7 May (w/c 4 May), the June quarter's 7 August");
    ok(g1.lines.find(l => l.id === 3).replaced && g1.sections.find(x => x.section === "tax").total === 800, "a typed VAT line is left out when the Hub works VAT out");
    ok(g1.closing[1] === 10000 + 1200 - 940 && g1.yearEnd === 10000 + 1200 - 940 - 800 && g1.lowest.amount === 9460 && g1.lowest.week === 18, "the running balance, year end and lowest point");
    const g2 = K.cashGrid({ firstWeek: "2026-03-30", weeks: 53, openingBalance: 0, openingVat: 0, vatWorked: false, vatStagger: 3 }, [sales, typedVat]);
    ok(g2.vat === null && !g2.lines.find(l => l.id === 3).replaced && g2.moneyOut[2] === 999, "with VAT not worked out, the typed VAT line counts");
    const refund = K.cashGrid({ firstWeek: "2026-03-30", weeks: 53, openingBalance: 0, openingVat: 0, vatWorked: true, vatStagger: 3 }, [ln(6, "investment", "out", { nominalCode: "0050", amounts: [0, 6000, ...Array(51).fill(0)] })]);
    ok(refund.vat.amounts[18] === -1000 && refund.moneyIn[18] === 1000, "VAT back from a purchase comes in as money in");
    ok("error" in K.checkRule({ rule: "percent", data: { of: [2], pct: 50 } }, 53, [1, 2], 2) && "error" in K.checkRule({ rule: "repeat", data: { amount: 10, every: "month", from: 5, to: 2 } }, 53, [], null) && "error" in K.checkRule({ rule: "repeat", data: { amount: 10, every: "fortnight", from: 0 } }, 53, [], null), "rules are checked: not a percentage of itself, weeks in order, a real how-often");
    const gg = K.groupGrid([
      { entityId: 1, name: "A", grid: K.cashGrid({ firstWeek: "2026-03-30", weeks: 3, openingBalance: 100, openingVat: 0, vatWorked: false, vatStagger: 3 }, [ln(1, "income", "in", { vat: false, amounts: [10, 10, 10] })]) },
      { entityId: 2, name: "B", grid: K.cashGrid({ firstWeek: "2026-04-06", weeks: 2, openingBalance: 50, openingVat: 0, vatWorked: false, vatStagger: 3 }, [ln(1, "overhead", "out", { vat: false, amounts: [5, 5] })]) },
    ]);
    ok(gg.dates.length === 3 && gg.closing.join() === "160,165,170" && gg.net.join() === "10,5,5" && gg.opening === 150, "the group adds companies up week by week, a later start joining from its first week");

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

    // ── Stage 2: the weekly grid and editing it ──────────────────────────────
    const V = `/api/finance/projections/versions/${done.versionId}`;
    let gv = await json(await a(V));
    ok(gv.weeks.length === 4 && gv.grid.closing.length === 4 && gv.settings.vatWorked === true && gv.settings.vatStagger === 3 && gv.parts.length === 2, "a version sends its weekly grid and settings");
    ok(gv.grid.moneyIn.reduce((x, y) => x + y, 0) === 8000 && gv.grid.moneyOut.reduce((x, y) => x + y, 0) === 11580 && gv.grid.vat.later === -1000, "money in and out add up; the VAT (back) falls after these four weeks");
    ok((await view(V, { method: "PATCH", body: JSON.stringify({ openingBalance: 1 }) })).status === 403, "view-only can't change the settings");
    ok((await a(V, { method: "PATCH", body: JSON.stringify({ openingBalance: "lots" }) })).status === 400 && (await a(V, { method: "PATCH", body: JSON.stringify({ vatStagger: 4 }) })).status === 400, "settings are checked");
    r = await a(V, { method: "PATCH", body: JSON.stringify({ openingBalance: 1000, vatStagger: 1, label: "V3 edited" }) });
    gv = await json(await a(V));
    ok(r.status === 200 && gv.grid.closing.join() === "1280,2760,8040,-2580" && gv.grid.lowest.week === 3 && gv.settings.vatStagger === 1 && gv.label === "V3 edited", "cash at the start runs through every week; lowest point found");
    const lid = n => gv.lines.find(l => l.name === n).id;
    const L = n => `${V}/lines/${lid(n)}`;
    r = await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ week: 1, amount: 120 }) });
    gv = await json(await a(V));
    ok(r.status === 200 && gv.lines.find(l => l.name === "Bank charges").amounts.join() === "20,120,20,20", "one week of a typed line can be changed");
    ok((await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ week: 9, amount: 1 }) })).status === 400 && (await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ week: 0, amount: "x" }) })).status === 400, "a week outside the version or a non-number is turned away");
    ok((await view(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ week: 0, amount: 1 }) })).status === 403, "view-only can't change figures");
    r = await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ rule: "repeat", data: { amount: 50, every: "week", from: 1, to: null } }) });
    gv = await json(await a(V));
    ok(r.status === 200 && gv.lines.find(l => l.name === "Bank charges").amounts.join() === "0,50,50,50" && gv.lines.find(l => l.name === "Bank charges").rule === "repeat", "a line can repeat an amount every week from a week");
    ok((await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ week: 0, amount: 5 }) })).status === 400, "a week can't be typed over a rule");
    r = await a(L("Staff wages"), { method: "PATCH", body: JSON.stringify({ rule: "percent", data: { of: [lid("Production Management")], pct: 50, exVat: true } }) });
    gv = await json(await a(V));
    ok(r.status === 200 && gv.lines.find(l => l.name === "Staff wages").amounts.join() === "0,500,0,250", "a percentage of another line, with its VAT taken off first");
    ok((await a(L("Production Management"), { method: "PATCH", body: JSON.stringify({ rule: "percent", data: { of: [lid("Staff wages")], pct: 10 } }) })).status === 400, "a circle of percentages is turned away");
    ok((await a(L("Production Management"), { method: "DELETE" })).status === 400, "a line others are worked out from can't be deleted");
    r = await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ rule: "typed" }) });
    gv = await json(await a(V));
    ok(r.status === 200 && gv.lines.find(l => l.name === "Bank charges").amounts.join() === "0,50,50,50" && gv.lines.find(l => l.name === "Bank charges").rule === "typed", "back to typed keeps the figures the rule gave");
    ok((await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ nominalCode: "4000" }) })).status === 400 && (await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ partEntityId: free.id + 999999 }) })).status === 400, "a Sage code must suit the section, and a part must be this company's");
    r = await a(L("Bank charges"), { method: "PATCH", body: JSON.stringify({ name: "Bank fees", nominalCode: "7900", partEntityId: rental.id, vat: true }) });
    gv = await json(await a(V));
    const fees = gv.lines.find(l => l.name === "Bank fees");
    ok(r.status === 200 && fees?.nominalCode === "7900" && fees.part.id === rental.id && fees.vat === true, "name, Sage code, part and VAT can be changed");
    ok((await a(`${V}/lines`, { method: "POST", body: JSON.stringify({ section: "overhead", name: "", nominalCode: "7100" }) })).status === 400 && (await a(`${V}/lines`, { method: "POST", body: JSON.stringify({ section: "nowhere", name: "x", nominalCode: "7100" }) })).status === 400, "a new line needs a name and a section");
    r = await a(`${V}/lines`, { method: "POST", body: JSON.stringify({ section: "overhead", name: "ZZ Example Rent", nominalCode: "7100" }) });
    const rentId = (await json(r)).id;
    await a(`${V}/lines/${rentId}`, { method: "PATCH", body: JSON.stringify({ amounts: [600, 0, 0, 0] }) });
    gv = await json(await a(V));
    const rent = gv.lines.find(l => l.id === rentId);
    ok(r.status === 200 && rent?.amounts.join() === "600,0,0,0" && rent.part.id === holder.id && rent.vat === true && rent.dir === "out", "a line can be added (on the company, with VAT for rent) and filled in");
    ok((await a(`${V}/lines/${rentId}`, { method: "PATCH", body: JSON.stringify({ amounts: [1, 2] }) })).status === 400, "filling in needs a figure for every week");

    // Save as new version: a copy, percentages pointing at the copy's own lines
    ok((await view(`${V}/copy`, { method: "POST", body: "{}" })).status === 403, "view-only can't save a new version");
    r = await a(`${V}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ After the van" }) });
    const cp = await json(r);
    const cv = await json(await a(`/api/finance/projections/versions/${cp.versionId}`));
    const cWages = cv.lines.find(l => l.name === "Staff wages");
    ok(r.status === 200 && cv.label === "ZZ After the van" && cv.lines.length === gv.lines.length && cv.staff.length === 2 && cv.settings.openingBalance === 1000, "Save as new version copies the lines, staff plan and settings");
    ok(cWages.ruleData.of.join() === String(cv.lines.find(l => l.name === "Production Management").id) && cWages.amounts.join() === "0,500,0,250", "a copied percentage line points at the copy's own line");
    await a(`/api/finance/projections/versions/${cp.versionId}/lines/${cv.lines.find(l => l.name === "ZZ Example Rent").id}`, { method: "DELETE" });
    ok((await json(await a(V))).lines.some(l => l.id === rentId), "changing the copy leaves the old version as it was");

    // Whole group
    ok((await f("/api/finance/projections/group?yearEnd=2027-03-31")).status === 403 && (await a("/api/finance/projections/group?yearEnd=soon")).status === 400, "the group view: freelancers can't; a year is needed");
    const gr = await json(await view("/api/finance/projections/group?yearEnd=2027-03-31"));
    const gc = gr.companies?.find(c => c.entityId === holder.id);
    ok(gc?.versionId === cp.versionId && gc.closing.at(-1) === (await json(await a(`/api/finance/projections/versions/${cp.versionId}`))).grid.yearEnd && !gr.companies.some(c => c.entityId === rental.id), "the group uses each company's newest version (parts aren't counted twice)");
    await a(`/api/finance/projections/versions/${cp.versionId}`, { method: "DELETE" });
    await a(V, { method: "PATCH", body: JSON.stringify({ label: "V3" }) });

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
