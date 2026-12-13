import { run } from "./lib.mjs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
const ExcelJS = require("exceljs");

// Finance › Projections, stage 1 (12 Dec 2026) and stage 2 (13 Dec 2026, the weekly cash grid) stage 3 (P&L, balance sheet, Excel), stage 4 (staff plan), stage 5 (Hub figures), stage 6 (purchase tests), stage 7 (compare versions) and the extras (PDF, pay review, actuals): a projections workbook read and matched to Sage codes by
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
  const made = { entities: [], keysBefore: new Map(), keys: [], deals: [] };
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
    // 14 Dec 2026: real workbooks copied from another year kept its week dates (one began on a Friday)
    ok(C.yearFirstMonday("2026-03-31") === "2025-03-31" && C.yearFirstMonday("2027-03-31") === "2026-03-30" && C.yearFirstMonday("2028-03-31") === "2027-03-29" && C.yearFirstMonday("2029-03-31") === "2028-03-27", "a year's first week is the Monday on or before 1 April");
    ok(!w.datesMoved, "a workbook with the year's own week dates isn't changed");
    {
      const sheets = await X.workbookGrids(buf);
      const moved = sheets.map(s => s.name.startsWith("Cashflow") ? { name: s.name.replace("31-03-27", "31-03-28"), grid: s.grid } : s);
      const w2 = C.readWorkbook(moved);
      ok(!("error" in w2) && w2.yearEnd === "2028-03-31" && w2.firstWeek === "2027-03-29" && w2.datesMoved === "2026-03-30" && w2.lines.length === w.lines.length, "week dates left over from another year go into the workbook's own year (and the preview says so)");
    }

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
    ok(monthly.filter(Boolean).length === 13 && monthly[0] === 100 && monthly[4] === 100 && !monthly[5] && !monthly[1], "monthly lands in each month's first week (its Friday in the month: w/c 27 Apr 2026 is May's; 53 weeks hold two Aprils)");
    ok(yr.filter((_, i) => K.repeatAmounts({ amount: 1, every: "quarter", from: 1, to: null }, yr)[i]).join() === "2026-04-27,2026-08-03,2026-11-02,2027-02-01", "quarterly is every third month from the start");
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

    // ── Stage 3: P&L and balance sheet rules, on their own ───────────────────
    const P = await import("../lib/projectionsPL.ts");
    ok(P.monthOfWeek("2026-03-30", "2027-03-31") === 0 && P.monthOfWeek("2026-04-20", "2027-03-31") === 0 && P.monthOfWeek("2026-04-27", "2027-03-31") === 1 && P.monthOfWeek("2026-12-28", "2027-03-31") === 9 && P.monthOfWeek("2027-03-29", "2027-03-31") === 11, "a week counts in its Friday's month (payday: w/c 27 Apr 2026 is May, w/c 28 Dec is January), kept inside April–March");
    ok(P.weeksInYear(K.weekDates("2026-03-30", 53), "2027-03-31").length === 52 && P.weeksInYear(K.weekDates("2026-03-23", 54), "2027-03-31")[0] === 0, "the 53rd week (into April) is next year's; an early week stays in");
    {
      // loan interest (14 Dec 2026): 5.2% on £52,000 builds £52 a week; each repayment pays the interest built up first
      const sp = P.loanSplit([0, 1000, 0, 0, 1000], 5.2, 52000);
      ok(sp.interest[1] === 104 && sp.capital[1] === 896 && Math.abs(sp.interest[4] - 153.31) < 0.02 && sp.interestTotal + sp.capitalTotal === 2000 && Math.abs(sp.owedEnd - (52000 - sp.capitalTotal)) < 0.01, "(on its own) a loan repayment pays the interest built up first, the rest comes off the loan");
      const small = P.loanSplit([0, 0, 0, 0, 10], 52, 10000);
      ok(small.interest[4] === 500 && small.capital[4] === -490 && small.unpaid === 490 && small.owedEnd === 10490, "(on its own) interest the repayments don't cover is added to the loan in the last week (and counts in the P&L)");
      // counted when earned: sales move earlier by the days clients take to pay, to whole weeks
      ok(P.shiftWeeks([1, 2, 3, 4], 1).join() === "2,3,4,4" && P.shiftWeeks([1, 2], 0).join() === "1,2", "(on its own) a week's work is what's paid that many weeks later; the last weeks are taken as paid then");
      const EL = (id, dir, code, amounts, vat = false) => ({ id, section: dir === "in" ? "income" : "overhead", dir, nominalCode: code, vat, partEntityId: null, amounts, replaced: false });
      const e = P.earnedLines([EL(1, "in", "4000", [120, 0, 0, 240, 0, 0], true), EL(2, "out", "7100", [0, 50, 0, 0, 0, 50]), EL(3, "out", "7000", [10, 10, 10, 10, 10, 10]), EL(4, "out", "5000", [5, 0, 0, 0, 0, 0])], 21, 7, new Set([4]));
      ok(e.lines[0].amounts.join() === "240,0,0,240,0,0" && e.sales.weeks === 3 && e.sales.paid === 300 && e.sales.earlier === 100 && e.sales.later === 200 && e.sales.earned === 400, "(on its own) sales 3 weeks earlier, without VAT: last year's work paid this year comes off");
      ok(e.lines[1].amounts.join() === "50,0,0,0,50,50" && e.costs.later === 50 && e.lines[2].amounts.every(x => x === 10) && e.lines[3].amounts[0] === 5, "(on its own) costs a week earlier; wages (70xx) and staff-plan lines stay put");
      ok(P.isLoanLine({ section: "debt", dir: "out", nominalCode: "2300" }) && !P.isLoanLine({ section: "other_in", dir: "in", nominalCode: "2300" }) && !P.isLoanLine({ section: "debt", dir: "out", nominalCode: "7900" }), "(on its own) only a repayment on a loan code can carry a rate");
    }
    ok(P.corporationTax(40000) === 7600 && P.corporationTax(300000) === 75000 && P.corporationTax(100000) === 22750 && P.corporationTax(40000, 1) === 8725 && P.corporationTax(-5) === 0, "corporation tax: 19%, 25%, marginal relief, limits shared with associated companies, nothing on a loss");
    ok(P.groupOf("0050") === "fixed" && P.groupOf("1100") === "debtors" && P.groupOf("1250") === "bank" && P.groupOf("2110") === "ct" && P.groupOf("2202") === "vat" && P.groupOf("2211") === "payroll" && P.groupOf("2310") === "loans" && P.groupOf("3200") === "reserves" && P.groupOf("4000") === null, "balance-sheet codes go to their accounts; 4000 and up are the P&L");
    {
      const W = 53, z = () => Array(W).fill(0), at = (i, v) => { const a = z(); a[i] = v; return a; };
      const L = (id, section, dir, code, vat, amounts, extra = {}) => ({ id, section, dir, nominalCode: code, vat, rule: "typed", ruleData: null, amounts, ...extra });
      const src = [
        L(1, "income", "in", "4000", true, z().map((_, i) => (i % 4 === 1 ? 12000 : 0))),
        L(2, "other_in", "in", "2300", false, at(5, 30000)),
        L(3, "investment", "out", "0050", true, at(10, 24000)),
        L(4, "tax", "out", "2202", false, at(6, 999)),
        L(5, "tax", "out", "2110", false, at(40, 8000)),
        L(6, "debt", "out", "2300", false, z(), { rule: "repeat", ruleData: JSON.stringify({ amount: 1000, every: "month", from: 8, to: null }) }),
        L(7, "cost_of_sales", "out", "5000", false, z(), { rule: "percent", ruleData: JSON.stringify({ of: [1], pct: 40, exVat: true }) }),
        L(8, "overhead", "out", "7100", true, z(), { rule: "repeat", ruleData: JSON.stringify({ amount: 3000, every: "quarter", from: 0, to: null }) }),
        L(9, "overhead", "out", "3200", false, at(30, 5000)),
      ];
      for (const vatWorked of [true, false]) {
        const g = K.cashGrid({ firstWeek: "2026-03-30", weeks: W, openingBalance: 15000, openingVat: 4000, vatWorked, vatStagger: 3 }, src);
        const ls = src.map(l => { const x = g.lines.find(y => y.id === l.id); return { ...l, partEntityId: l.id === 8 ? 99 : 7, amounts: x.amounts, replaced: x.replaced }; });
        const st = { dates: g.dates, yearEnd: "2027-03-31", entityId: 7, openingBalance: 15000, openingVat: 4000, vatWorked, vatPaid: g.vat?.total ?? 0, closingCash: g.yearEnd,
          start: { fixed: 20000, stock: 5000, debtors: 18000, creditors: 9000, ct: 8000, loans: 10000, capital: 100 }, yearEndTyped: { stock: 7500, debtors: null, creditors: 12000 }, depYears: 4, depOpening: 5000, aia: true, associated: 1 };
        const pl = P.profitAndLoss(ls, st), bs = P.balanceSheet(ls, st, pl);
        ok(Math.abs(bs.check) < 0.01 && bs.equity.start === bs.net.start, `the balance sheet balances, start and year end (VAT ${vatWorked ? "worked out" : "typed"})`);
        if (vatWorked) {
          const r = g2 => bs.rows.find(x => x.group === g2);
          ok(r("loans").end === 10000 + 30000 - 11000 && r("ct").end === 8000 - 8000 + pl.ct.tax && r("vat").end === g.vat.later && r("stock").end === 7500 && r("creditors").end === 12000, "loans, corporation tax, VAT owed and typed year-end figures roll on");
          ok(pl.extras.find(e => e.label === "Change in stock").total === -2500 && pl.extras.find(e => e.label === "Change in money we owe").total === 3000 && Math.round(pl.extras.find(e => e.label === "Depreciation").total) === 9167, "stock and creditor changes and depreciation go in the P&L");
          ok(pl.ct.taxable === Math.round((pl.netTotal + 9166.67 - 20000) * 100) / 100 || Math.abs(pl.ct.taxable - (pl.netTotal + 9166.67 - 20000)) < 0.05, "taxable profit adds depreciation back and takes purchases off (AIA)");
          ok(pl.sections[0].total === 130000 && pl.sections[1].total === 52000 - 2500 && Math.abs(r("reserves").end - (r("reserves").start + pl.afterTax - 5000)) < 0.02, "P&L ex VAT: sales, cost of sales (less the stock rise); reserves take the profit after tax less a dividend");
          const part = P.profitAndLoss(ls, st, 99);
          ok(part.sections[0].total === 0 && part.sections[2].total === 12500 && part.ct === null, "a part of the company shows only its own lines, with no tax");
        }
      }
      const tb = P.readTrialBalance([["Trial Balance"], ["N/C", "Name", "Debit", "Credit"], ["0050", "Motor Vehicles", "20,000.00", ""], ["0051", "MV Depreciation", "", "5000"], ["1100", "Debtors", "12000", ""], ["1200", "Bank", "8000", ""], ["2100", "Creditors", "", "6000"], ["2202", "VAT", "", "3000"], ["3000", "Shares", "", "100"], ["3200", "P&L", "", "10000"], ["4000", "Sales", "", "50000"], ["7100", "Rent", "34100", ""]]);
      ok(tb.start.fixed === 15000 && tb.start.debtors === 12000 && tb.start.creditors === 6000 && tb.start.capital === 100 && tb.bank === 8000 && tb.vat === 3000 && tb.reserves === 25900 && tb.codes === 10, "a Sage trial balance: accounts by code, bank and VAT apart, the open year's profit into reserves");
      ok("error" in P.readTrialBalance([["nothing", "here"]]), "a file with no codes is turned away");
    }

    // ── Stage 4: staff plan sums, on their own ──────────────────────────────
    {
      const S = await import("../lib/projectionsStaff.ts");
      const R = S.DEFAULT_RATES, yr = Array(12).fill(true);
      const person = (o) => ({ id: 1, salary: 36000, director: false, months: yr, niOverride: null, pensionOverride: null, entityId: null, counted: true, ...o });
      const p1 = S.personMonths(person({}), R);
      ok(p1.wages[0] === 3000 && p1.ni[0] === 387.5 && p1.pension[0] === 105 && p1.totals.ni === 4650 && p1.totals.pension === 1260, "NI is 15% of pay above £5,000 ÷ 12 a month; pension 3.5% of the whole salary");
      const rv = S.personMonths(person({}), { ...R, reviewPct: 10 }), own = S.personMonths(person({ reviewed: 30000 }), { ...R, reviewPct: 10 });
      ok(rv.paid === 39600 && rv.wages[0] === 3300 && rv.pension[0] === 115.5 && own.paid === 30000 && own.wages[0] === 2500 && S.ratesOf('{"reviewPct":5}').reviewPct === 5 && S.ratesOf("{}").reviewPct === 0, "pay review from 1 April: salary + the % all year (NI and pension follow), or their own salary from 1 April");
      const d1 = S.personMonths(person({ salary: 60000, director: true }), R);
      ok(d1.ni[0] === 0 && d1.ni[1] === 750 && d1.totals.ni === 8250, "a director's NI starts once the year's pay passes £5,000");
      const o1 = S.personMonths(person({ months: yr.map((_, i) => i < 6), niOverride: 600, pensionOverride: 0 }), R);
      ok(o1.totals.wages === 18000 && o1.ni[0] === 100 && o1.ni[6] === 0 && o1.totals.pension === 0, "paid months only; a person's own yearly NI or pension is spread over their months");
      ok(S.personMonths(person({ salary: 4800 }), R).totals.ni === 0, "no NI below the threshold");
      const c1 = S.staffCalc([person({}), person({ id: 2, salary: 60000, director: true }), person({ id: 3, counted: false })], R, true);
      ok(c1.totals.niBefore === 12900 && c1.totals.ea === 10500 && c1.totals.ni === 2400 && c1.months.ea[0] === 387.5 && c1.totals.wages === 96000, "Employment Allowance comes off the company's NI from April until used; other companies' staff aren't counted");
      ok(S.staffCalc([person({})], R, false).totals.ea === 0, "no allowance when the company doesn't claim it");
      const wd = K.weekDates("2026-03-30", 53);
      const pw = S.payWeeks(wd, "2027-03-31", false), pl8 = S.payWeeks(wd, "2027-03-31", true);
      ok(wd[pw[0]] === "2026-04-20" && wd[pw[11]] === "2027-03-22" && wd[pl8[0]] === "2026-05-18" && pl8[11] === -1, "paid in each month's last week (holding its last Friday: 24 Apr 2026, 26 Mar 2027), or the month after in the week holding the 22nd");
      const wk = S.staffWeekly(c1, { kind: "ni", who: "all", later: false }, wd, "2027-03-31", () => true);
      ok(Math.round(wk.reduce((x, y) => x + y, 0)) === 2400 && wk[pw[0]] === 0, "a NI line takes off its share of the allowance");
      const wg = S.staffWeekly(c1, { kind: "wages", who: "all", later: true }, wd, "2027-03-31", p => p.id === 1);
      ok(wg[pw[0]] === 3000 && wg.filter(Boolean).length === 12, "wages are never paid the month after; a line can cover some people only");
      ok(S.ratesOf('{"niRate":13.8}').niRate === 13.8 && S.ratesOf("rubbish").niThreshold === 5000, "stored rates fall back to the defaults");
      const gs = S.guessStaffLines([{ id: 1, name: "Staff Salaries", section: "overhead" }, { id: 2, name: "Employers NIC", section: "overhead" }, { id: 3, name: "Pension contributions", section: "overhead" }, { id: 4, name: "Freelance crew wages", section: "cost_of_sales" }]);
      ok(gs.wages === 1 && gs.ni === 2 && gs.pension === 3, "Link lines guesses the wages, NI and pension lines by name");
      ok(K.checkRule({ rule: "staff", data: { kind: "ni", later: true } }, 4, [], null).ruleData === '{"kind":"ni","who":"all","later":true}' && "error" in K.checkRule({ rule: "staff", data: { kind: "bonus" } }, 4, [], null) && K.parseRule("staff", '{"kind":"pension"}').data.who === "all" && K.parseRule("staff", '{"kind":"bonus"}').rule === "typed", "a staff rule is checked and stored");
    }

    // ── Stage 5: the Hub's figures on a projection's weeks, on their own ────
    {
      const H = await import("../lib/projectionsHubCore.ts");
      const hd = K.weekDates("2026-12-07", 6); // w/c 7 Dec 2026 to w/c 11 Jan 2027
      ok(H.weekOf(hd, "2026-12-13") === 0 && H.weekOf(hd, "2026-12-14") === 1 && H.weekOf(hd, "2026-12-01") === -1 && H.weekOf(hd, "2027-02-01") === 6, "a day's week");
      ok(H.fromWeek(hd, "2026-12-16") === 1 && H.fromWeek(hd, "2026-11-01") === 0 && H.fromWeek(hd, "2027-03-01") === null, "the Hub covers this week on (all of a year to come, none of one that's over)");
      const fl = [
        { date: "2026-12-01", amount: 500, dir: "in", group: "Sales invoices", label: "ZZ overdue", entityId: 7 },
        { date: "2026-12-30", amount: 250, dir: "in", group: "Sales invoices", label: "ZZ later", entityId: 7 },
        { date: "2026-12-30", amount: 100, dir: "in", group: "Sales invoices", label: "ZZ rental", entityId: 8 },
        { date: "2026-12-30", amount: 999, dir: "in", group: "Sales invoices", label: "ZZ other company", entityId: 9 },
        { date: "2026-12-30", amount: 999, dir: "out", group: "Purchase invoices", label: "ZZ no company", entityId: null },
        { date: "2027-03-01", amount: 999, dir: "in", group: "Sales invoices", label: "ZZ after the weeks", entityId: 7 },
        { date: "2026-12-22", amount: 80, dir: "out", group: "Regular money out", label: "ZZ rent", entityId: 7 },
      ];
      const hs = H.hubSources(fl, hd, "2026-12-16", [7, 8]);
      const si = hs.sources.find(x => x.key === "Sales invoices|7");
      ok(hs.from === 1 && si.amounts.join() === "0,500,0,250,0,0" && si.items[0].overdue && si.total === 750, "overdue money counts this week; the rest in its own week");
      ok(hs.sources.find(x => x.key === "Sales invoices|8").total === 100 && !hs.sources.some(x => x.total === 999) && hs.unassigned === 1, "split by part; other companies, later weeks and items with no company left out (and counted)");
      ok(hs.sources[0].dir === "in" && hs.sources.at(-1).key === "Regular money out|7", "money in first, then money out");
      ok(H.applySource([1, 2, 3, 4], [9, 9, 9, 9], 2).join() === "1,2,9,9", "Use these keeps the earlier weeks");
      const pf = H.pipelineFlows([{ title: "ZZ deal", value: 10000, weight: 40, closeDate: "2026-12-10", entityId: 7 }, { title: "ZZ no date", value: 5000, weight: 50, closeDate: null, entityId: 7 }, { title: "ZZ lost", value: 5000, weight: 0, closeDate: "2026-12-10", entityId: 7 }]);
      ok(pf.length === 1 && pf[0].amount === 4800 && pf[0].date === "2027-01-09", "the weighted pipeline: value × weight, with VAT, 30 days after closing");
      const bc = H.bankCheck([{ amount: 900, asOf: "2026-12-05" }, { amount: 1500, asOf: "2026-12-15" }], hd, [1000, 1200, 1300, 1400, 1500, 1600], "2026-12-16");
      ok(bc.nearStart.amount === 900 && bc.now.week === 1 && bc.now.projected === 1200 && bc.now.difference === 300, "a bank balance near the start, and the latest against what was expected that week");
      ok(H.bankCheck([{ amount: 1, asOf: "2026-10-01" }], hd, [0, 0, 0, 0, 0, 0], "2026-12-16").nearStart === null && H.bankCheck([], hd, [], "2026-12-16").now === null, "no balance near the start, or none at all");
    }

    // ── Stage 6: purchase tests, on their own ───────────────────────────────
    {
      const I = await import("../lib/projectionsIdeas.ts");
      const d6 = K.weekDates("2026-03-30", 53);
      const idea = o => ({ id: 1, name: "ZZ Van", nominalCode: "0050", partEntityId: null, price: 1000, vat: true, vatBack: true, way: "once", week: 10, depositPct: null, balanceWeek: null, deposit: null, monthly: null, months: null, firstPayWeek: null, depYears: 0, ...o });
      const once = I.ideaPayments(idea({}), d6, 3);
      ok(once.buy[10] === 1000 && once.vat[10] === 200 && once.back[18] === -200 && once.inYear === 1000 && once.afterYear === 0, "all at once: price and VAT that week, VAT back with the June quarter (paid 7 August)");
      ok(I.ideaPayments(idea({ vatBack: false }), d6, 3).inYear === 1200 && I.ideaPayments(idea({ vat: false }), d6, 3).inYear === 1000, "VAT not claimed back, or no VAT");
      const dep = I.ideaPayments(idea({ way: "deposit", depositPct: 25, week: 0, balanceWeek: 10 }), d6, 3);
      ok(dep.buy[0] === 250 && dep.buy[10] === 750 && dep.vat[0] === 50 && dep.back[5] === -50 && dep.vat[10] === 150, "deposit then balance, each with its VAT (March's VAT back in May)");
      const fin = I.ideaPayments(idea({ way: "finance", price: 6000, deposit: 1000, monthly: 200, months: 30, week: 0, firstPayWeek: 4 }), d6, 3);
      ok(fin.buy[0] === 1000 && fin.vat[0] === 1200 && fin.finance[4] === 200 && fin.finance[3] === 0 && fin.financePaid === 12 && fin.afterYear === 3600 && fin.interest === 1000, "on finance: deposit plus all the VAT, then monthly from the next month's first week; the rest after the year");
      ok(I.ideaPayments(idea({ week: 52 }), d6, 3).afterYear === -200, "VAT back after the year is counted there");
      const ls6 = I.ideaLines(idea({ way: "finance", price: 6000, deposit: 1000, monthly: 200, months: 30, week: 0, firstPayWeek: 4 }), d6, 3, -10);
      ok(ls6.length === 4 && ls6.every(l => l.id < 0 && !l.vat) && ls6[0].section === "investment" && ls6[1].nominalCode === "2310", "an idea as test lines (VAT handled apart from the version's)");
      ok(I.depreciationThisYear(idea({ price: 1200, depYears: 1 }), d6, "2027-03-31") === 1000 && I.depreciationThisYear(idea({}), d6, "2027-03-31") === 0, "depreciation for the rest of the year it's bought");
      const add1 = I.linesToAdd(idea({ way: "finance", price: 6000, deposit: 1000, monthly: 200, months: 30, week: 0, firstPayWeek: 4 }), d6, 3, true, "2310");
      ok(add1.length === 3 && add1[0].amounts[0] === 7200 && add1[0].vat && add1[1].section === "other_in" && add1[1].amounts[0] === 5000 && add1[2].amounts[4] === 200, "Add to the projection on finance: purchase with VAT, the finance in, the monthly payments");
      const add2 = I.linesToAdd(idea({}), d6, 3, false, "2310");
      ok(add2.length === 2 && add2[0].amounts[10] === 1200 && !add2[0].vat && add2[1].nominalCode === "2202" && add2[1].amounts[18] === -200, "without worked-out VAT, the VAT back is its own VAT line");
      const ci = (o) => I.checkIdea({ name: "ZZ", price: 100, way: "once", week: 0, ...o }, 4);
      ok("data" in ci({}) && "error" in ci({ name: "" }) && "error" in ci({ price: 0 }) && "error" in ci({ way: "lease" }) && "error" in ci({ week: 4 }) && "error" in ci({ way: "deposit", depositPct: 100, balanceWeek: 1 }) && "error" in ci({ way: "deposit", depositPct: 20, week: 2, balanceWeek: 1 }) && "error" in ci({ way: "finance", deposit: 10, monthly: 5, months: 0, firstPayWeek: 1 }) && "error" in ci({ way: "finance", deposit: 500, monthly: 5, months: 3, firstPayWeek: 1 }), "ideas are checked");
    }

    // ── Stage 7: comparing versions, on its own ──────────────────────────────
    {
      const C = await import("../lib/projectionsCompare.ts");
      const L = (o) => ({ section: "overhead", dir: "out", nominalCode: "7100", partEntityId: 1, name: "Rent", total: 100, replaced: false, ...o });
      const A = { dates: ["2026-04-06", "2026-04-13"], closing: [10, 20], vatTotal: 50, lines: [L({}), L({ name: "Rent store", total: 50 }), L({ section: "income", nominalCode: "4000", name: "Sales", total: 900 }), L({ section: "tax", nominalCode: "2202", total: 999, replaced: true })] };
      const B = { dates: ["2026-04-13", "2026-04-20"], closing: [25, 5], vatTotal: 70, lines: [L({ name: "Rent (new)", total: 200 }), L({ section: "income", nominalCode: "4000", name: "Sales", total: 900 }), L({ nominalCode: "7200", name: "Light", total: 30 })] };
      const rows = C.compareRows(A, B);
      const r7100 = rows.find(r => r.nominalCode === "7100"), vat = rows.find(r => r.section === "tax");
      ok(r7100.a === 150 && r7100.b === 200 && r7100.diff === 50 && r7100.names.join() === "Rent,Rent store,Rent (new)", "lines are matched by section, Sage code and part, whatever their names");
      ok(vat.a === 50 && vat.b === 70 && rows.filter(r => r.section === "tax").length === 1 && rows.find(r => r.nominalCode === "7200").a === 0, "a replaced VAT line is left out and the worked-out VAT is its own row; a new code shows £0 before");
      ok(rows[0].section === "income" && rows.filter(r => r.section === "overhead").map(r => r.nominalCode).join() === "7100,7200", "sections in order, biggest change first");
      const up = C.lineUp(A, B);
      ok(up.dates.length === 3 && up.a.join() === "10,20," && up.b.join() === ",25,5", "weeks lined up by date, with gaps");
      ok(C.biggestGap(up.dates, up.a, up.b).diff === 5 && C.biggestGap(["x"], [1], [1]) === null, "the week they differ most");
    }

    // ── Extras: cash by month for the PDF ────────────────────────────────────
    {
      const M = await import("../lib/projectionsMonthly.ts");
      const d = K.weekDates("2026-03-30", 53);
      const one = d.map(() => 1);
      const m = M.monthlyCash({ dates: d, sections: [{ section: "income", amounts: one }], moneyIn: one, moneyOut: d.map(() => 0), opening: d.map((_, i) => i), closing: d.map((_, i) => i + 1) }, "2027-03-31");
      ok(m.left === 1 && m.moneyIn.reduce((a, b) => a + b, 0) === 52 && m.moneyIn[0] === 4 && m.sections[0].months[0] === 4, "weeks go to the month of their Friday (30 Mar 2026 counts in April); the 53rd week is left out");
      ok(m.opening[0] === 0 && m.closing[0] === 4 && m.closing[11] === 52 && m.net[1] === m.moneyIn[1], "each month opens with its first week and closes with its last");
    }

    // ── Extras: actual figures against the projection (rules) ──────────────
    {
      const AC = await import("../lib/projectionsActualsCore.ts");
      const d = K.weekDates("2026-03-30", 6);
      ok(AC.pastWeeks(d, "2026-04-15") === 2 && AC.pastWeeks(d, "2026-03-01") === 0 && AC.pastWeeks(d, "2027-01-01") === 6, "the weeks that are over: those before the week holding today");
      const sp = AC.splitByLines(120, [{ net: 75, code: "4000" }, { net: 25, code: null }], "4900");
      ok(sp.find(x => x.code === "4000").amount === 90 && sp.find(x => x.code === "4900").amount === 30 && AC.splitByLines(50, [], "4000")[0].amount === 50, "a payment splits across its invoice's lines by value (no code = the invoice's)");
      const moves = [
        { date: "2026-03-31", dir: "in", amount: 900, code: "4000", source: "payment" },
        { date: "2026-04-08", dir: "out", amount: 300, code: "7100", source: "wise" },
        { date: "2026-04-09", dir: "in", amount: 50, code: null, source: "wise" },
        { date: "2026-04-14", dir: "in", amount: 9999, code: "4000", source: "wise" },
      ];
      const c = AC.actualsCompare(d, "2026-04-15", { moneyIn: [1000, 1000, 1000, 0, 0, 0], moneyOut: [200, 200, 200, 0, 0, 0] }, [{ dir: "in", code: "4000", amounts: [1000, 1000, 1000] }, { dir: "out", code: "7100", amounts: [200, 200, 200] }], [0, -40, 0], moves);
      ok(c.weeks === 2 && c.totals.projIn === 2000 && c.totals.actIn === 950 && c.totals.actOut === 300 && c.week.actIn.join() === "900,50" && c.movements === 3, "past weeks only: projected and actual money in and out");
      ok(c.rows[0].code === "4000" && c.rows[0].diff === -1100 && c.rows.find(r => r.dir === "in" && r.code === "2202")?.projected === 40 && c.unmatched.count === 1 && c.unmatched.in === 50, "by Sage code, biggest difference first; a VAT refund as money in; lines not coded yet counted apart");
      const m = AC.pastMonths(d, c.week);
      ok(m.length === 1 && m[0].month === "2026-04" && m[0].actIn === 950 && m[0].projIn === 2000, "weeks to months by their Friday (30 Mar 2026 counts in April)");
      const fb = AC.fromBank(d, [10, 10, 10, 10, 10, 10], { amount: 500, asOf: "2026-04-14" });
      ok(fb.week === 2 && fb.closing[1] === null && fb.closing[2] === 510 && fb.yearEnd === 540 && AC.fromBank(d, [0], { amount: 1, asOf: "2025-01-01" }) === null, "the cash runs on from the real bank balance's week");
    }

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

    // ── A new Sage code from inside Projections (the import's "+ New Sage code…") ──
    {
      const NC = "/api/finance/projections/nominal-codes";
      const add = (who, body) => who(NC, { method: "POST", body: JSON.stringify(body) });
      await db.nominalCode.deleteMany({ where: { code: "8987" } });
      ok((await add(view, { code: "8987", name: "ZZ Example new code" })).status === 403 && (await add(f, { code: "8987", name: "ZZ" })).status === 403, "view-only and freelancers can't add a Sage code");
      ok((await add(pj, { code: "89A7", name: "ZZ" })).status === 400 && (await add(pj, { code: "8987", name: " " })).status === 400, "a code is 4 to 8 numbers, with a name");
      r = await add(pj, { code: "8987", name: "ZZ Example new code" });
      const nc = await json(r);
      ok(r.status === 200 && nc.code === "8987" && nc.existed === false && (await json(await a("/api/finance/nominal-codes"))).codes.some(c => c.code === "8987"), "someone who can edit projections adds a code to the Hub's one Sage list");
      await db.nominalCode.updateMany({ where: { code: "8987" }, data: { active: false } });
      r = await add(pj, { code: "8987", name: "anything" });
      const ex = await json(r);
      ok(ex.existed === true && ex.name === "ZZ Example new code" && (await db.nominalCode.findFirst({ where: { book: "psg", code: "8987" } })).active === true, "a code already there is given back as it is (a hidden one shown again)");
      const pvNew = await json(await imp(pj, { choices: { [String(pl("ZZ Mystery cost").row)]: "8987" } }));
      ok(pvNew.lines.find(x => x.label === "ZZ Mystery cost").code === "8987" && pvNew.nominals.some(n => n.code === "8987"), "the import takes the new code for a line");
      await db.nominalCode.deleteMany({ where: { code: "8987" } });
    }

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
    {
      // a loan repayment with a rate: interest to the P&L (7903), the rest off the loan; cash the same
      const before = await json(await a(V));
      const lr = await json(await a(`${V}/lines`, { method: "POST", body: JSON.stringify({ section: "debt", name: "ZZ Example bank loan", nominalCode: "2300", vat: false }) }));
      await a(`${V}/lines/${lr.id}`, { method: "PATCH", body: JSON.stringify({ amounts: [1000, 0, 0, 1000] }) });
      const bad1 = await a(`${V}/lines/${fees.id}`, { method: "PATCH", body: JSON.stringify({ loanRate: 5 }) });
      const ok1 = await a(`${V}/lines/${lr.id}`, { method: "PATCH", body: JSON.stringify({ loanRate: 5.2, loanOwed: 50000 }) });
      const gl = await json(await a(V));
      const irow = gl.pl.all.sections[2].rows.find(x => x.code === "7903");
      const ln = gl.loans?.find(x => x.lineId === lr.id);
      ok(bad1.status === 400 && ok1.status === 200 && gl.lines.find(l => l.id === lr.id)?.loanRate === 5.2 && gl.nominalNames["7903"], "a rate only goes on a loan repayment line; it's kept, and 7903 has a name");
      ok(irow && Math.abs(irow.total - 197.15) < 0.02 && ln && Math.abs(ln.owedEnd - 48197.15) < 0.02 && Math.abs(gl.bs.check) < 0.01 && gl.bs.cash.end === before.bs.cash.end - 2000, "the repayments split: £197.15 interest in the P&L, the loan down by the rest, cash down by the full £2,000, and it balances");
      await a(`${V}/lines/${lr.id}`, { method: "DELETE" });
      // counted when earned: days saved on the version, the earned P&L comes back
      const d1 = await a(V, { method: "PATCH", body: JSON.stringify({ debtorDays: 7, creditorDays: 0 }) });
      const d2 = await a(V, { method: "PATCH", body: JSON.stringify({ debtorDays: 999 }) });
      const ge = await json(await a(V));
      ok(d1.status === 200 && d2.status === 400 && ge.plSettings.debtorDays === 7 && ge.earned?.sales.weeks === 1 && ge.earned.pl.sections.length === 3, "the days clients take to pay are saved (0–180) and the P&L counted when earned comes back");
      await a(V, { method: "PATCH", body: JSON.stringify({ debtorDays: null, creditorDays: null }) });
      ok((await json(await a(V))).earned === null, "with no days set there's no earned P&L");
    }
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
    // the group's P&L and balance sheet
    {
      const mine = await json(await a(`/api/finance/projections/versions/${cp.versionId}`));
      const sm = gr.summary?.find(c => c.entityId === holder.id);
      ok(sm && sm.sales === mine.pl.all.sections[0].total && sm.net === mine.pl.all.netTotal && sm.cashEnd === mine.bs.cash.end && sm.netAssetsEnd === mine.bs.net.end, "the group's company table has each company's own P&L and year-end figures");
      const add = k => Math.round(gr.summary.reduce((t, c) => t + c[k], 0) * 100) / 100;
      ok(Math.abs(gr.pl.netTotal - add("net")) < 0.02 && Math.abs(gr.pl.sections[0].total - add("sales")) < 0.02 && Math.abs(gr.bs.cash.end - add("cashEnd")) < 0.02 && Math.abs(gr.bs.net.end - add("netAssetsEnd")) < 0.02, "the group P&L and balance sheet add the companies up");
      ok(gr.pl.sections.every(sec => Math.abs(sec.rows.reduce((t, r) => t + r.total, 0) + gr.pl.extras.filter(e => e.section === sec.key).reduce((t, e) => t + e.total, 0) - sec.total) < 0.05), "each section's codes add up to its total");
      ok(typeof gr.nominalNames === "object" && !JSON.stringify(gr).includes('"salary"'), "the group view sends Sage code names and no one's pay");
      const G = await import("../lib/projectionsGroupAccounts.ts");
      const m = (n) => Array(12).fill(n);
      const pl = (code, n, ct) => ({ sections: [{ key: "sales", rows: [{ code, months: m(n), total: n * 12, lines: [1] }], months: m(n), total: n * 12 }, { key: "cos", rows: [], months: m(0), total: 0 }, { key: "overheads", rows: [{ code: "7100", months: m(n / 2), total: n * 6, lines: [2] }], months: m(n / 2), total: n * 6 }],
        extras: [], gross: m(n), grossTotal: n * 12, net: m(n / 2), netTotal: n * 6, ct: ct ? { taxable: n * 6, tax: ct, associated: 1 } : null, afterTax: ct ? n * 6 - ct : null });
      const bs = (cash, chk = 0) => ({ rows: [{ group: "fixed", start: 10, end: 20 }, { group: "reserves", start: 5, end: 15 }], cash: { start: cash, end: cash + 1 }, assets: { start: 10 + cash, end: 21 + cash }, liabilities: { start: 0, end: 0 }, net: { start: 10 + cash, end: 21 + cash }, equity: { start: 10 + cash, end: 21 + cash }, check: chk, profitAfterTax: 0 });
      const two = [{ entityId: 1, name: "A", label: "V1", versionId: 1, pl: pl("4000", 100, 50), bs: bs(1000) }, { entityId: 2, name: "B", label: "V2", versionId: 2, pl: pl("4000", 10, 0), bs: bs(-300, 5) }];
      const gp = G.groupPL(two), gb = G.groupBS(two), gs = G.groupSummary(two);
      ok(gp.sections[0].rows.length === 1 && gp.sections[0].rows[0].total === 1320 && gp.sections[0].rows[0].months[0] === 110 && gp.sections[0].rows[0].lines.length === 2, "(on its own) the same Sage code in two companies is one row, added up");
      ok(gp.netTotal === 660 && gp.ct?.tax === 50 && gp.ct.associated === 1 && gp.afterTax === 610, "(on its own) tax is each company's estimate added; a company without one counts its profit before tax");
      ok(gb.cash.end === 702 && gb.rows.find(r => r.group === "fixed").end === 40 && gb.rows.find(r => r.group === "stock").end === 0 && gb.check === 5, "(on its own) the balance sheet adds line by line, and a company that doesn't balance shows in the group's check");
      ok(gs[1].balances === false && gs[0].afterTax === 550 && gs[1].afterTax === 60, "(on its own) the company table flags one that doesn't balance");
      ok(G.groupPL([]).afterTax === null && G.groupBS([]).cash.end === 0, "(on its own) no companies: nothing to add");
    }
    await a(`/api/finance/projections/versions/${cp.versionId}`, { method: "DELETE" });
    await a(V, { method: "PATCH", body: JSON.stringify({ label: "V3" }) });

    // ── Stage 3: P&L, balance sheet, trial balance, Excel ─────────────────────
    let pv3 = await json(await a(V));
    ok(pv3.pl?.all.sections[0].total === 2500 && pv3.pl.all.sections[2].total === 1375 && pv3.pl.all.netTotal === 1125 && pv3.pl.all.ct.tax === 0 && pv3.pl.all.afterTax === 1125, "the P&L: sales and costs without VAT, net profit; purchases take taxable profit below nothing, so no tax");
    ok(pv3.pl.parts[rental.id]?.sections[0].total === 1000 && pv3.pl.parts[rental.id].netTotal === 875, "Rental/Crew's own P&L");
    ok(Math.abs(pv3.bs.check) < 0.01 && pv3.bs.rows.find(r => r.group === "fixed").end === 7500 && pv3.bs.rows.find(r => r.group === "loans").end === 5000, "the balance sheet balances, with the van and the loan");
    ok((await view(V, { method: "PATCH", body: JSON.stringify({ depYears: 5 }) })).status === 403, "view-only can't change the P&L settings");
    ok((await a(V, { method: "PATCH", body: JSON.stringify({ depYears: 99 }) })).status === 400 && (await a(V, { method: "PATCH", body: JSON.stringify({ associated: -1 }) })).status === 400 && (await a(V, { method: "PATCH", body: JSON.stringify({ yearEndTyped: { stock: "lots" } }) })).status === 400, "P&L settings are checked");
    r = await a(V, { method: "PATCH", body: JSON.stringify({ depYears: 5, aia: false, associated: 0, yearEndTyped: { stock: 2000 }, startBalances: { stock: 1500, capital: 100 } }) });
    pv3 = await json(await a(V));
    const dep = pv3.pl.all.extras.find(e => e.label === "Depreciation");
    ok(r.status === 200 && dep.total === 1500 && pv3.pl.all.extras.find(e => e.label === "Change in stock").total === -500 && pv3.plSettings.startSource === "Typed in", "depreciation over 5 years, and a typed year-end stock goes through the P&L");
    ok(pv3.pl.all.ct.taxable === 1125 + 500 && pv3.pl.all.ct.tax === Math.round(1625 * 0.19 * 100) / 100 && Math.abs(pv3.bs.check) < 0.01, "without the allowance the purchase isn't taken off; still balances");
    r = await a(V, { method: "PATCH", body: JSON.stringify({ yearEndTyped: { stock: null } }) });
    ok(!(await json(await a(V))).pl.all.extras.some(e => e.label === "Change in stock"), "clearing a year-end figure carries the start on again");
    const tbCsv = "Trial Balance,,,\nN/C,Name,Debit,Credit\n0050,Vans,20000,\n1100,Debtors,5000,\n1200,Bank,7000,\n2100,Creditors,,4000\n2202,VAT,,1500\n3000,Shares,,100\n3200,\"Profit and Loss, b/f\",,26400\n";
    const tbUp = body => a(`${V}/trial-balance`, { method: "POST", body: JSON.stringify(body) });
    ok((await view(`${V}/trial-balance`, { method: "POST", body: JSON.stringify({ file: Buffer.from(tbCsv).toString("base64"), fileName: "tb.csv" }) })).status === 403 && (await tbUp({ file: Buffer.from("no codes here").toString("base64"), fileName: "x.csv" })).status === 400, "a trial balance: view-only can't load one; one without codes is turned away");
    r = await tbUp({ file: Buffer.from(tbCsv).toString("base64"), fileName: "ZZ Example TB.csv", setCash: true });
    const tbr = await json(r);
    pv3 = await json(await a(V));
    const rs = g2 => pv3.bs.rows.find(x => x.group === g2);
    ok(r.status === 200 && tbr.codes === 7 && pv3.settings.openingBalance === 7000 && pv3.settings.openingVat === 1500 && pv3.plSettings.startSource.includes("ZZ Example TB.csv"), "loading a Sage trial balance sets last year end, and this version's cash and VAT at the start");
    ok(rs("fixed").start === 20000 && rs("debtors").start === 5000 && rs("creditors").start === 4000 && rs("reserves").start === 26400 && rs("stock").start === 0 && Math.abs(pv3.bs.check) < 0.01, "the trial balance's figures are the start of the balance sheet, and it balances");
    let x = await view(`${V}/export`);
    const xbuf = Buffer.from(await x.arrayBuffer());
    ok(x.status === 200 && xbuf.subarray(0, 2).toString() === "PK" && (x.headers.get("content-disposition") ?? "").includes(".xlsx"), "view-only can download the version as Excel");
    const xwb = new ExcelJS.Workbook(); await xwb.xlsx.load(xbuf);
    ok(xwb.worksheets.map(w => w.name).slice(0, 3).join() === "Cashflow,P&L,Balance sheet" && !JSON.stringify(xwb.getWorksheet("Cashflow").getSheetValues()).includes("31234"), "the Excel file has the cash, P&L and balance sheet, and no pay");
    ok((await f(`${V}/export`)).status === 403, "freelancers can't download it");
    r = await a(`${V}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ P&L copy" }) });
    const cp3 = await json(r);
    const c3 = await json(await a(`/api/finance/projections/versions/${cp3.versionId}`));
    ok(c3.plSettings.depYears === 5 && c3.plSettings.aia === false && c3.plSettings.start.fixed === 20000, "Save as new version keeps the P&L settings; last year end is shared by the year");
    await a(`/api/finance/projections/versions/${cp3.versionId}`, { method: "DELETE" });

    // ── Stage 4: the staff plan ──────────────────────────────────────────────
    const SP = `${V}/staff`;
    let s4 = await json(await a(V));
    const mgr = s4.staff[0];
    ok(s4.staffPlan?.rates.niRate === 15 && s4.staffPlan.eaClaim === true && mgr.counted && mgr.worked.wages === Math.round(31234 / 12 * 100) / 100 * 2 && s4.staffPlan.guess.wages === lid("Staff wages"), "a version sends the staff plan worked out, and guesses the wages line");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, projections: true }) } });
    const ns = await login(member.email);
    const nsv = await json(await ns(V));
    ok(nsv.staff.every(x => x.salary === null && x.worked === null && x.niOverride === null) && nsv.staffPlan.totals.wages > 0 && !JSON.stringify(nsv.staff).includes("31234"), "without See salaries: no one's pay or NI, but the company's totals");
    ok((await ns(SP, { method: "POST", body: JSON.stringify({ role: "ZZ Example Hire", salary: 1 }) })).status === 403 && (await view(SP, { method: "POST", body: JSON.stringify({ role: "ZZ Example Hire", salary: 1 }) })).status === 403, "changing the staff plan needs edit access and See salaries");
    ok((await view(V, { method: "PATCH", body: JSON.stringify({ eaClaim: false }) })).status === 403, "view-only can't change the rates");
    const sp = body => a(SP, { method: "POST", body: JSON.stringify(body) });
    ok((await sp({ salary: 1000 })).status === 400 && (await sp({ role: "ZZ", salary: -1 })).status === 400 && (await sp({ role: "ZZ", salary: 1, entityId: 99999999 })).status === 400 && (await sp({ role: "ZZ", salary: 1, months: [true] })).status === 400, "a person needs a role, a salary of £0 or more, a Hub company and 12 months");
    r = await sp({ role: "ZZ Example Hire", name: "", salary: 24000, entityId: rental.id });
    const hire = (await json(r)).id;
    s4 = await json(await a(V));
    const h4 = s4.staff.find(x => x.id === hire);
    ok(r.status === 200 && h4.company === "ZZ Example Rental/Crew" && h4.counted && h4.name === null && h4.months.every(Boolean) && h4.worked.wages === 24000 && h4.worked.ni === 2850 && h4.worked.pension === 840, "a person added (employed by the Rental/Crew part counts in the company), paid all year");
    ok(s4.staffPlan.totals.ea === s4.staffPlan.totals.niBefore && s4.staffPlan.totals.ni === 0, "the Employment Allowance covers this small NI bill");
    r = await a(L("Staff wages"), { method: "PATCH", body: JSON.stringify({ rule: "staff", data: { kind: "wages" } }) });
    s4 = await json(await a(V));
    const aprWages = Math.round((31234 / 12 + 2000) * 100) / 100;
    ok(r.status === 200 && s4.lines.find(l => l.name === "Staff wages").amounts.join() === `0,0,0,${aprWages}` && s4.staffPlan.linked.includes(lid("Staff wages")), "a line from the staff plan: April's wages in April's last week");
    await a(L("Staff wages"), { method: "PATCH", body: JSON.stringify({ rule: "staff", data: { kind: "wages", who: "part" } }) });
    s4 = await json(await a(V));
    const wPart = s4.lines.find(l => l.name === "Staff wages");
    ok(wPart.amounts[3] === (wPart.part?.id === rental.id ? 2000 : Math.round(31234 / 12 * 100) / 100), "a line can cover only the people its part employs");
    r = await a(`${V}/lines`, { method: "POST", body: JSON.stringify({ section: "overhead", name: "ZZ Employer NI", nominalCode: "7004" }) });
    const niLine = (await json(r)).id;
    await a(`${V}/lines/${niLine}`, { method: "PATCH", body: JSON.stringify({ rule: "staff", data: { kind: "ni" } }) });
    let niAm = (await json(await a(V))).lines.find(l => l.id === niLine).amounts;
    ok(niAm.every(x => x === 0), "NI after the allowance: nothing to pay yet");
    r = await a(V, { method: "PATCH", body: JSON.stringify({ eaClaim: false }) });
    niAm = (await json(await a(V))).lines.find(l => l.id === niLine).amounts;
    const aprNi = Math.round(((31234 / 12 - 5000 / 12) * 0.15 + (2000 - 5000 / 12) * 0.15) * 100) / 100;
    ok(r.status === 200 && Math.abs(niAm[3] - aprNi) < 0.02, "without the allowance, April's NI is paid with April's wages");
    await a(`${V}/lines/${niLine}`, { method: "PATCH", body: JSON.stringify({ rule: "staff", data: { kind: "ni", later: true } }) });
    ok((await json(await a(V))).lines.find(l => l.id === niLine).amounts.every(x => x === 0), "NI paid the month after falls in May, after these four weeks");
    ok((await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { niRate: 80 } }) })).status === 400 && (await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { ea: "lots" } }) })).status === 400, "rates are checked");
    r = await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { niRate: 13.8, niThreshold: 9100 } }) });
    s4 = await json(await a(V));
    ok(r.status === 200 && s4.staffPlan.rates.niRate === 13.8 && s4.staffPlan.rates.pensionRate === 3.5 && s4.staff.find(x => x.id === hire).worked.ni === Math.round(12 * Math.round((2000 - 9100 / 12) * 0.138 * 100) / 100 * 100) / 100, "changing one rate keeps the others and works NI out again");
    await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { niRate: 15, niThreshold: 5000 } }) });
    // pay review from 1 April
    ok((await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { reviewPct: 500 } }) })).status === 400, "the pay review is checked");
    r = await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { reviewPct: 10 } }) });
    s4 = await json(await a(V));
    let hr = s4.staff.find(x => x.id === hire);
    ok(r.status === 200 && s4.staffPlan.rates.reviewPct === 10 && hr.salary === 24000 && hr.paid === 26400 && hr.worked.wages === 26400 && hr.reviewedSalary === null, "a 10% review lifts the year's pay; the salary typed stays as last year's");
    r = await a(`${SP}/${hire}`, { method: "PATCH", body: JSON.stringify({ reviewedSalary: 25000 }) });
    hr = (await json(await a(V))).staff.find(x => x.id === hire);
    ok(r.status === 200 && hr.paid === 25000 && Math.abs(hr.worked.wages - 25000) < 0.1 && (await a(`${SP}/${hire}`, { method: "PATCH", body: JSON.stringify({ reviewedSalary: -5 }) })).status === 400, "someone's own salary from 1 April replaces the review for them");
    ok((await json(await ns(V))).staff.every(x => x.reviewedSalary === null && x.paid === null), "without See salaries the reviewed pay is hidden too");
    await a(`${SP}/${hire}`, { method: "PATCH", body: JSON.stringify({ reviewedSalary: null }) });
    await a(V, { method: "PATCH", body: JSON.stringify({ staffRates: { reviewPct: 0 } }) });
    const pp = (id, body) => a(`${SP}/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    r = await pp(hire, { niOverride: 1200, months: Array(12).fill(false).map((_, i) => i >= 6), director: true });
    s4 = await json(await a(V));
    const h5 = s4.staff.find(x => x.id === hire);
    ok(r.status === 200 && h5.worked.ni === 1200 && h5.niOverride === 1200 && h5.worked.wages === 12000 && h5.director, "their own NI figure, months paid and director can be changed");
    ok((await pp(hire, { niOverride: null })).status === 200 && (await json(await a(V))).staff.find(x => x.id === hire).niOverride === null, "clearing their own figure goes back to the worked-out one");
    ok((await ns(`${SP}/${hire}`, { method: "PATCH", body: JSON.stringify({ salary: 1 }) })).status === 403 && (await a(`/api/finance/projections/versions/999999999/staff/${hire}`, { method: "PATCH", body: "{}" })).status === 404, "only with See salaries, and only in its own version");
    r = await a(`${V}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ Staff copy" }) });
    const cp4 = await json(r);
    const c4 = await json(await a(`/api/finance/projections/versions/${cp4.versionId}`));
    ok(c4.staff.length === 3 && c4.staffPlan.linked.length === 2 && c4.staffPlan.eaClaim === false, "Save as new version keeps the staff plan and its lines");
    await a(`/api/finance/projections/versions/${cp4.versionId}`, { method: "DELETE" });
    x = await a(`${V}/export`);
    ok(!JSON.stringify(await (async () => { const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(Buffer.from(await x.arrayBuffer())); return wb2.worksheets.map(w2 => w2.getSheetValues()); })()).match(/31234|24000/), "the Excel file still has no pay");
    ok((await a(`${SP}/${hire}`, { method: "DELETE" })).status === 200 && (await json(await a(V))).staff.length === 2, "a person can be taken out");
    await a(V, { method: "PATCH", body: JSON.stringify({ eaClaim: true }) });

    // ── Stage 5: what the Hub knows ──────────────────────────────────────────
    const old5 = await json(await a(`${V}/hub`));
    ok(old5.from === null && old5.sources.length === 0, "a year that's over has nothing still to come");
    {
      const DAYMS = 86400e3;
      const now = new Date(), todayT = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const monday = todayT - ((new Date(todayT).getUTCDay() + 6) % 7) * DAYMS;
      const hv = await db.projectionVersion.create({ data: { projectionId: v1.projectionId, number: 90, label: "ZZ Hub test", firstWeek: new Date(monday - 7 * DAYMS), weeks: 6, createdById: admin.id, openingBalance: 1000, weekNotes: "[]" } });
      const HV = `/api/finance/projections/versions/${hv.id}`;
      const rent = await db.projectionLine.create({ data: { versionId: hv.id, section: "overhead", dir: "out", nominalCode: "7100", name: "ZZ Rent", partEntityId: holder.id, vat: true, amounts: JSON.stringify([50, 50, 50, 50, 50, 50]), sortOrder: 1 } });
      const pipe = await db.projectionLine.create({ data: { versionId: hv.id, section: "income", dir: "in", nominalCode: "4000", name: "ZZ New work", partEntityId: rental.id, vat: true, rule: "repeat", ruleData: JSON.stringify({ amount: 10, every: "week", from: 0, to: null }), amounts: "[]", sortOrder: 2 } });
      await db.cashFlowItem.create({ data: { entityId: holder.id, label: "ZZ Example storage", direction: "out", amount: 100, every: "week", startDate: new Date(monday + 7 * DAYMS) } });
      const deal = await db.opportunity.create({ data: { title: "ZZ Example deal", type: "other", stage: "proposal", value: 10000, probability: 40, closeDate: new Date(monday - 10 * DAYMS), entityId: rental.id } });
      made.deals.push(deal.id);
      await db.bankBalance.create({ data: { entityId: holder.id, amount: 5000, asOf: new Date(monday) } });
      let h5 = await json(await view(`${HV}/hub`));
      const reg = h5.sources?.find(x => x.key === `Regular money out|${holder.id}`), pip = h5.sources?.find(x => x.key === `Weighted pipeline|${rental.id}`);
      ok(h5.from === 1 && reg?.amounts.join() === "0,0,100,100,100,100" && reg.total === 400 && pip?.total === 4800 && pip.amounts[3] === 4800, "the Hub's regular items and weighted pipeline on the version's weeks, by part, from this week");
      ok(h5.sources.every(x => [holder.id, rental.id].includes(x.partId)) && h5.parts.length === 2, "only this company's figures");
      const hgrid = (await json(await a(HV))).grid;
      ok(h5.bank.nearStart?.amount === 5000 && h5.bank.now?.amount === 5000 && h5.bank.now.week === 1 && h5.bank.now.difference === Math.round((5000 - hgrid.opening[1]) * 100) / 100, "the bank balance against the projection");
      const takeSource = (who, body) => who(`${HV}/hub`, { method: "POST", body: JSON.stringify(body) });
      ok((await takeSource(view, { key: reg.key, lineId: rent.id })).status === 403, "view-only can't use the Hub's figures");
      ok((await takeSource(a, { key: "ZZ nothing|1", lineId: rent.id })).status === 400 && (await takeSource(a, { key: reg.key, lineId: pipe.id })).status === 400 && (await takeSource(a, { key: reg.key, lineId: lid("Production Management") })).status === 400, "Use these needs a source the Hub has, money the same way, and a line in this version");
      r = await takeSource(a, { key: reg.key, lineId: rent.id });
      let hl = await json(await a(HV));
      ok(r.status === 200 && hl.lines.find(l => l.id === rent.id).amounts.join() === "50,0,100,100,100,100", "Use these: the Hub's figures from this week on, earlier weeks kept");
      h5 = await json(await a(`${HV}/hub`));
      const reg2 = h5.sources.find(x => x.key === reg.key);
      ok(reg2.lineId === rent.id && reg2.onLine === 400, "the line remembers its source and agrees with it");
      r = await takeSource(a, { key: pip.key, lineId: pipe.id });
      hl = await json(await a(HV));
      const pl5 = hl.lines.find(l => l.id === pipe.id);
      ok(r.status === 200 && pl5.rule === "typed" && pl5.amounts.join() === "10,0,0,4800,0,0", "a line on a rule becomes typed, keeping the rule's earlier weeks");
      r = await a(HV, { method: "PATCH", body: JSON.stringify({ openingBalance: 1000 + h5.bank.now.difference }) });
      ok((await json(await a(`${HV}/hub`))).bank.now.difference === 0, "lining the start up with the bank");
      r = await a(`${HV}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ Hub copy" }) });
      const hc = await json(r);
      ok((await json(await a(`/api/finance/projections/versions/${hc.versionId}/hub`))).sources.find(x => x.key === reg.key)?.lineId != null, "Save as new version keeps which line took which Hub figures");
      ok((await f(`${HV}/hub`)).status === 403, "freelancers can't see the Hub's figures");
      await a(`/api/finance/projections/versions/${hc.versionId}`, { method: "DELETE" });
      await a(HV, { method: "DELETE" });
    }

    // ── Extras: actual figures against the projection ──────────────────────
    {
      const DAYMS = 86400e3;
      const now = new Date(), todayT = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const monday = todayT - ((new Date(todayT).getUTCDay() + 6) % 7) * DAYMS;
      const av = await db.projectionVersion.create({ data: { projectionId: v1.projectionId, number: 91, label: "ZZ Actuals test", firstWeek: new Date(monday - 14 * DAYMS), weeks: 6, createdById: admin.id, openingBalance: 1000, vatWorked: false, weekNotes: "[]" } });
      const AV = `/api/finance/projections/versions/${av.id}`;
      await db.projectionLine.create({ data: { versionId: av.id, section: "income", dir: "in", nominalCode: "4000", name: "ZZ Sales", vat: false, amounts: JSON.stringify([1000, 1000, 1000, 1000, 1000, 1000]), sortOrder: 1 } });
      await db.projectionLine.create({ data: { versionId: av.id, section: "overhead", dir: "out", nominalCode: "7100", name: "ZZ Rent", vat: false, amounts: JSON.stringify([200, 200, 200, 200, 200, 200]), sortOrder: 2 } });
      const inv = await db.companyInvoice.create({ data: { type: "sales", description: "ZZ Example invoice", party: "ZZ Example client", entityId: holder.id, netAmount: 1000, vatAmount: 200, status: "paid", lines: { create: [{ description: "ZZ work", quantity: 1, unitPrice: 1000, nominalCode: "4000" }] } } });
      const p1 = await db.invoicePayment.create({ data: { invoiceId: inv.id, amount: 960, paidOn: new Date(monday - 13 * DAYMS) } });
      const p2 = await db.invoicePayment.create({ data: { invoiceId: inv.id, amount: 240, paidOn: new Date(monday - 6 * DAYMS) } });
      const p0 = await db.invoicePayment.create({ data: { invoiceId: inv.id, amount: 500, paidOn: new Date(monday - 40 * DAYMS) } });
      const bl = (o) => db.bankLine.create({ data: { externalId: `ZZ-actuals-${Math.random()}`, currency: "GBP", ...o } });
      const bank = [
        await bl({ date: new Date(monday - 6 * DAYMS), amount: 240, direction: "in", status: "matched", invoiceId: inv.id, paymentId: p2.id, entityId: holder.id }),
        await bl({ date: new Date(monday - 5 * DAYMS), amount: 250, direction: "out", status: "coded", nominalCode: "7100", entityId: rental.id }),
        await bl({ date: new Date(monday - 5 * DAYMS), amount: 100, direction: "in", status: "new", entityId: holder.id }),
        await bl({ date: new Date(monday - 5 * DAYMS), amount: 999, direction: "out", status: "ignored", entityId: holder.id }),
      ];
      const x = await json(await view(`${AV}/actuals`));
      const row = (dir, code) => x.rows?.find(r => r.dir === dir && r.code === code);
      ok(x.weeks === 2 && x.totals?.projIn === 2000 && x.totals.projOut === 400 && x.totals.actIn === 1300 && x.totals.actOut === 250, "actual money so far: invoice payments and the bank feed, the company's and its parts', set-aside lines and earlier payments left out (view-only too)");
      ok(row("in", "4000")?.actual === 1200 && row("in", "4000").diff === -800 && row("out", "7100")?.actual === 250 && row("in", null)?.actual === 100 && x.unmatched.count === 1, "by Sage code: a payment the bank feed matched counts once; unmatched lines apart");
      ok(x.bank?.amount === 5000 && x.cash?.week === 2 && x.cash.closing[2] === 5800 && x.cash.yearEnd === 8200 && x.cash.projectedYearEnd === 1000 + 6 * 800, "the cash from the real bank balance on, against the projection's year end");
      ok(x.months.reduce((t, m) => t + m.actIn, 0) === 1300 && x.dates.length === 2, "by month as well");
      ok((await f(`${AV}/actuals`)).status === 403 && (await a("/api/finance/projections/versions/99999999/actuals")).status === 404, "freelancers can't; a missing version is a 404");
      // rolling the real figures in
      const rp = await json(await view(`${AV}/roll-in`));
      ok(rp.weeks === 2 && rp.changed === 2 && rp.added.length === 1 && rp.added[0].code === "9998" && rp.uncoded.in === 100 && rp.before.yearEnd === 1000 + 6 * 800 && rp.after.yearEnd === Math.round(1000 + 1300 - 250 + 4 * 800), "roll the real figures in: what it would do (view-only can look)");
      ok((await view(`${AV}/roll-in`, { method: "POST", body: "{}" })).status === 403, "…saving it needs edit access");
      const rr = await json(await a(`${AV}/roll-in`, { method: "POST", body: JSON.stringify({ label: "ZZ Rolled" }) }));
      const RV = `/api/finance/projections/versions/${rr.versionId}`;
      const rv = await json(await a(RV));
      const ln = n => rv.lines.find(l => l.name === n);
      ok(rr.label === "ZZ Rolled" && rv.actual?.weeks === 2 && rv.actual.from === "ZZ Actuals test" && ln("ZZ Sales").amounts.join() === "960,240,1000,1000,1000,1000" && ln("ZZ Rent").amounts.join() === "0,250,200,200,200,200", "…saved as a new version: the weeks that are over take the real money, the rest stay");
      const sus = rv.lines.find(l => l.nominalCode === "9998");
      ok(sus && sus.section === "other_in" && sus.amounts[1] === 100 && rv.grid.closing[1] === 1000 + 960 + 240 - 250 + 100 && Math.abs(rv.bs.check) < 0.01, "…money not coded yet goes on 9998, and the balance sheet still balances");
      ok((await json(await a(AV))).lines.find(l => l.name === "ZZ Sales").amounts[0] === 1000, "…and the version it came from stays as it was");
      // what if
      const wi = await json(await view(`${AV}/what-if?sales=-50`));
      ok(wi.from === 2 && wi.after.moneyIn === wi.before.moneyIn - 2000 && wi.after.yearEnd === wi.before.yearEnd - 2000 && wi.after.closing[1] === wi.before.closing[1], "what if: sales down 50% from this week on (the weeks that are over don't change)");
      const wl = await json(await view(`${AV}/what-if?inLate=4`));
      ok(wl.past.in === 4000 && wl.after.yearEnd === wl.before.yearEnd - 4000, "what if: customers paying 4 weeks late pushes this year's money past the year end");
      const wc = await json(await view(`${AV}/what-if?overheads=100&sales=900`));
      ok(wc.knobs.sales === 200 && wc.after.moneyOut === wc.before.moneyOut + 800, "what if: running costs doubled; the sliders are kept within their range");
      ok((await f(`${AV}/what-if`)).status === 403, "freelancers can't try what if");
      await a(RV, { method: "DELETE" });
      await db.bankLine.deleteMany({ where: { id: { in: bank.map(b => b.id) } } });
      await db.invoicePayment.deleteMany({ where: { id: { in: [p0.id, p1.id, p2.id] } } });
      await db.companyInvoice.delete({ where: { id: inv.id } });
      await a(AV, { method: "DELETE" });
    }

    // ── Stage 6: purchase tests ──────────────────────────────────────────────
    {
      const IV = `${V}/ideas`;
      const g6 = (await json(await a(V))).grid;
      let t6 = await json(await a(IV));
      ok(t6.base?.closing.join() === g6.closing.join() && t6.ideas.length === 0 && !t6.anyOn && t6.warnBelow === 0, "the purchase tests start from the version as it is");
      const van = { name: "ZZ Example van", nominalCode: "0050", price: 1000, way: "once", week: 1 };
      const tryUrl = b => `${IV}?try=${encodeURIComponent(JSON.stringify(b))}`;
      let r6 = await view(tryUrl(van));
      const q6 = await json(r6);
      ok(r6.status === 200 && q6.quick.inYear === 1200 && q6.with.closing[1] === Math.round((g6.closing[1] - 1200) * 100) / 100 && q6.anyOn && (await json(await a(IV))).ideas.length === 0, "a quick test (view-only can try one): nothing saved, VAT back falls after these weeks");
      ok((await view(IV, { method: "POST", body: JSON.stringify(van) })).status === 403 && (await f(IV)).status === 403, "saving needs edit access; freelancers can't see tests");
      const bad6 = b => a(tryUrl({ ...van, ...b }));
      ok((await bad6({ nominalCode: "4000" })).status === 400 && (await bad6({ price: 0 })).status === 400 && (await bad6({ way: "deposit", depositPct: 50, week: 2, balanceWeek: 1 })).status === 400 && (await bad6({ partEntityId: 99999999 })).status === 400, "an idea needs a fixed-asset code, a price, sensible weeks and a part of this company");
      r6 = await a(IV, { method: "POST", body: JSON.stringify({ name: "ZZ Example lights", nominalCode: "0020", price: 2000, way: "deposit", depositPct: 50, week: 0, balanceWeek: 2, partEntityId: rental.id }) });
      const lights = (await json(r6)).id;
      t6 = await json(await a(IV));
      const li = t6.ideas.find(i => i.id === lights);
      ok(r6.status === 200 && li.on && li.partEntityId === rental.id && t6.anyOn && t6.with.yearEnd === Math.round((t6.base.yearEnd - 2400) * 100) / 100 && li.effect.inYear === 2400 && li.effect.yearEnd === t6.with.yearEnd, "a saved idea is in \"with the ideas\" and shows its effect alone");
      await a(`${IV}/${lights}`, { method: "PATCH", body: JSON.stringify({ on: false }) });
      ok(!(await json(await a(IV))).anyOn, "switching an idea off takes it out");
      r6 = await a(`${IV}/${lights}`, { method: "PATCH", body: JSON.stringify({ price: 3000 }) });
      ok(r6.status === 200 && (await json(await a(IV))).ideas.find(i => i.id === lights).effect.inYear === 3600 && (await a(`${IV}/${lights}`, { method: "PATCH", body: JSON.stringify({ way: "finance" }) })).status === 400, "an idea can be changed, and is checked whole");
      ok((await a(V, { method: "PATCH", body: JSON.stringify({ warnBelow: "lots" }) })).status === 400 && (await a(V, { method: "PATCH", body: JSON.stringify({ warnBelow: 500000 }) })).status === 200 && (await json(await a(IV))).warnBelow === 500000, "the warning level is set and checked");
      r6 = await a(IV, { method: "POST", body: JSON.stringify({ name: "ZZ Example truck", nominalCode: "0050", price: 6000, way: "finance", deposit: 1000, monthly: 200, months: 36, week: 0, firstPayWeek: 1, depYears: 5 }) });
      const truck = (await json(r6)).id;
      const tr = (await json(await a(IV))).ideas.find(i => i.id === truck);
      ok(tr.effect.inYear === 2200 && tr.effect.afterYear === 6000 && tr.effect.interest === 2200 && tr.effect.depreciation > 0, "on finance: deposit and VAT now, the payments and VAT back after these weeks, the finance cost and depreciation shown");
      r6 = await a(`${IV}/${truck}/apply`, { method: "POST" });
      const gv6 = await json(await a(V));
      const trLines = gv6.lines.filter(l => l.name.startsWith("ZZ Example truck"));
      ok(r6.status === 200 && trLines.length === 3 && trLines.find(l => l.section === "investment").amounts[0] === 7200 && trLines.find(l => l.section === "other_in").amounts[0] === 5000 && gv6.grid.closing[0] === Math.round((g6.closing[0] - 2200) * 100) / 100, "Add to the projection: the purchase, the finance and the payments as lines; the cash moves by the deposit and VAT");
      const tr2 = (await json(await a(IV))).ideas.find(i => i.id === truck);
      ok(tr2.appliedAt && !tr2.on && (await a(`${IV}/${truck}/apply`, { method: "POST" })).status === 400 && (await view(`${IV}/${lights}/apply`, { method: "POST" })).status === 403, "an added idea is marked and not added twice; view-only can't add");
      r6 = await a(`${V}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ Ideas copy" }) });
      const cp6 = await json(r6);
      const c6 = await json(await a(`/api/finance/projections/versions/${cp6.versionId}/ideas`));
      ok(c6.ideas.length === 2 && c6.warnBelow === 500000 && c6.ideas.some(i => i.appliedAt), "Save as new version keeps the ideas and the warning level");
      await a(`/api/finance/projections/versions/${cp6.versionId}`, { method: "DELETE" });
      ok((await a(`${IV}/${lights}`, { method: "DELETE" })).status === 200 && (await json(await a(IV))).ideas.length === 1, "an idea can be deleted");
    }

    // ── From Sage ───────────────────────────────────────────────────────────
    {
      const SG = await import("../lib/projectionsSageCore.ts");
      // reading a Sage export: Debit/Credit columns, a signed Net column, and codes in "N/C:" headings
      const dc = SG.readSageActivity(SG.csvRows("ZZ Example Ltd,,,,\nType,Date,N/C,Details,Debit,Credit\nSI,03/05/2026,4000,ZZ Show fee,,1000.00\nPI,10/05/2026,7100,ZZ Rent,250.00,\nSI,02/06/2026,4000,ZZ Show fee,,500\nBP,04/06/2026,1200,ZZ Bank,99,\nJD,bad,4000,x,1,\n"));
      ok(!("error" in dc) && dc.byCode["4000"]["2026-05"] === -1000 && dc.byCode["4000"]["2026-06"] === -500 && dc.byCode["7100"]["2026-05"] === 250 && !dc.byCode["1200"] && dc.rows === 3 && dc.from === "2026-05-03" && dc.to === "2026-06-02" && dc.skipped === 1, "(on its own) reads Date, N/C, Debit and Credit; leaves out balance sheet codes and rows it can't read");
      const net = SG.readSageActivity([["Date", "Account", "Net"], ["2026-04-30", "5000", 120], [46153, "4000", "(80.00)"]]);
      ok(!("error" in net) && net.byCode["5000"]["2026-04"] === 120 && net.byCode["4000"]["2026-05"] === -80, "(on its own) a signed Net column, Excel day numbers and bracketed negatives");
      const hd = SG.readSageActivity(SG.csvRows("N/C: 4000 Name: Sales\nNo,Type,Date,Details,Debit,Credit\n1,SI,01/04/2026,ZZ,,300\nN/C: 7100 Name: Rent\n2,PI,02/04/2026,ZZ,40,\n"));
      ok(!("error" in hd) && hd.byCode["4000"]["2026-04"] === -300 && hd.byCode["7100"]["2026-04"] === 40, "(on its own) a Nominal Activity report with the code in a heading above its rows");
      ok("error" in SG.readSageActivity([["a", "b"], ["1", "2"]]) && "error" in SG.readSageActivity([["Date", "N/C", "Net"], ["01/04/2026", "1200", "5"]]), "(on its own) a file without the columns, or with no P&L codes, is turned down");
      ok(SG.dateOf("31/02/2026") === null && SG.dateOf("1/4/26") === "2026-04-01" && SG.yearMonths("2027-03-31")[0] === "2026-04" && SG.yearMonths("2027-03-31")[11] === "2027-03", "(on its own) dates and the year's months");
      const m = (arr) => [...arr, ...Array(12 - arr.length).fill(0)];
      const fakePL = { sections: [{ key: "sales", rows: [{ code: "4000", months: m([900, 900, 900]), total: 2700, lines: [] }], months: m([900, 900, 900]), total: 2700 }, { key: "cos", rows: [], months: m([]), total: 0 }, { key: "overheads", rows: [{ code: "7100", months: m([200, 200, 200]), total: 600, lines: [] }], months: m([200, 200, 200]), total: 600 }],
        extras: [{ code: "8000", label: "Depreciation", section: "overheads", months: m([10, 10, 10]), total: 30 }], gross: m([900, 900, 900]), grossTotal: 2700, net: m([690, 690, 690]), netTotal: 2070, ct: null, afterTax: null };
      const sc = SG.sageCompare(fakePL, { byCode: { "4000": { "2026-04": -1000, "2026-05": -800, "2026-06": -5000 }, "7100": { "2026-04": 250 }, "7500": { "2026-05": 30 } }, to: "2026-06-15" }, "2027-03-31");
      const r4 = sc.rows.find(r => r.code === "4000"), r75 = sc.rows.find(r => r.code === "7500"), r80 = sc.rows.find(r => r.code === "8000");
      ok(sc.months === 2 && sc.through === "2026-05-31" && r4.projected === 1800 && r4.sage === 1800 && r4.diff === 0, "(on its own) only whole months count, and Sage's credits on sales codes are sales");
      ok(r75?.section === "overheads" && r75.projected === 0 && r75.sage === 30 && r80?.projected === 20 && r80.sage === 0, "(on its own) a code only in Sage, and the P&L's depreciation, both show");
      ok(sc.sage.net === 1800 - 250 - 30 && sc.projected.net === 1800 - 400 - 20 && sc.byMonth.length === 2 && sc.byMonth[0].sage === 1000 - 250, "(on its own) profit so far, and by month");

      // uploading one
      const SA = `${V}/sage-actuals`;
      const csv = "Type,Date,N/C,Details,Debit,Credit\nSI,15/04/2026,4000,ZZ Show fee,,7777.00\nPI,20/05/2026,7100,ZZ Rent,1234.00,\nPI,03/12/2026,7100,ZZ Rent,1,\n";
      const up = (who, body) => who(SA, { method: "POST", body: JSON.stringify(body) });
      const file = `data:text/csv;base64,${Buffer.from(csv).toString("base64")}`;
      ok((await up(view, { file, fileName: "ZZ Sage.csv" })).status === 403 && (await up(f, { file, fileName: "ZZ Sage.csv" })).status === 403, "view-only and freelancers can't upload Sage figures");
      ok((await up(a, {})).status === 400 && (await up(a, { file: `data:text/csv;base64,${Buffer.from("nothing,here\n1,2").toString("base64")}` })).status === 400, "no file, or one without the columns, is turned down");
      const ur = await up(a, { file, fileName: "ZZ Sage.csv" });
      const ud = await json(ur);
      ok(ur.status === 200 && ud.rows === 3 && ud.from === "2026-04-15" && ud.to === "2026-12-03", "a Sage export uploads");
      const act = await json(await view(`${V}/actuals`));
      const s4 = act.sage?.rows.find(r => r.code === "4000"), s71 = act.sage?.rows.find(r => r.code === "7100");
      ok(act.sage?.file === "ZZ Sage.csv" && act.sage.months === 8 && act.sage.through === "2026-11-30" && s4?.sage === 7777 && s71?.sage === 1234 && typeof s4.projected === "number", "Actual so far sets Sage's figures against the P&L for the whole months (view-only too)");
      const copy = await json(await a(`${V}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ Sage copy" }) }));
      ok((await json(await a(`/api/finance/projections/versions/${copy.versionId}/actuals`))).sage?.file === "ZZ Sage.csv", "every version of the year shares them");
      await a(`/api/finance/projections/versions/${copy.versionId}`, { method: "DELETE" });
      const xw = new ExcelJS.Workbook(); await xw.xlsx.load(Buffer.from(await (await a(`${V}/export`)).arrayBuffer()));
      const fs1 = xw.getWorksheet("From Sage against the P&L");
      ok(fs1 && JSON.stringify(fs1.getSheetValues()).includes("7777"), "the Excel download has a From Sage sheet");
      ok((await view(SA, { method: "DELETE" })).status === 403 && (await a(SA, { method: "DELETE" })).status === 200 && (await json(await a(`${V}/actuals`))).sage === null, "Take these off removes them (not view-only)");
    }

    // ── Main version, last year's tax, losses, inter-company, group relief, the Monday warning ──
    {
      const W53 = 53, at = (i, n) => Array.from({ length: W53 }, (_, k) => (k === i ? n : 0));
      const mkYear = async (ye, first, start = "{}") => {
        const p = await db.projection.create({ data: { entityId: holder.id, yearEnd: new Date(`${ye}T00:00:00Z`), startBalances: start } });
        const ver = await db.projectionVersion.create({ data: { projectionId: p.id, number: 1, label: "ZZ V1", firstWeek: new Date(`${first}T00:00:00Z`), weeks: W53, createdById: admin.id, openingBalance: 20000, openingVat: 0, weekNotes: "[]" } });
        await db.projectionLine.create({ data: { versionId: ver.id, section: "income", dir: "in", nominalCode: "4000", name: "ZZ Fees", vat: false, amounts: JSON.stringify(Array(W53).fill(100)), sortOrder: 1 } });
        return { p, ver, U: `/api/finance/projections/versions/${ver.id}` };
      };
      // last year's corporation tax, paid automatically
      const y29 = await mkYear("2029-03-31", "2028-04-03", JSON.stringify({ ct: 5000 }));
      let g29 = await json(await a(y29.U));
      const auto = g29.grid.auto?.find(l => l.id === -1);
      const dueWeek = g29.weeks.findIndex(d => d <= "2029-01-01" && "2029-01-01" < new Date(new Date(`${d}T00:00:00Z`).getTime() + 7 * 864e5).toISOString().slice(0, 10));
      ok(g29.ct?.due === "2029-01-01" && auto && auto.total === 5000 && auto.amounts[dueWeek] === 5000 && g29.ct.week === dueWeek, "last year's corporation tax is paid automatically 9 months and a day after last year end");
      const ctRow = r => g29.bs.rows.find(x => x.group === r);
      ok(ctRow("ct").start === 5000 && Math.abs(ctRow("ct").end - g29.pl.all.ct.tax) < 0.01 && Math.abs(g29.bs.check) < 0.01, "…it clears the tax owed on the balance sheet, which still balances");
      {
        const xw = new ExcelJS.Workbook(); await xw.xlsx.load(Buffer.from(await (await a(`${y29.U}/export`)).arrayBuffer()));
        let row = null; xw.getWorksheet("Cashflow")?.eachRow(r => { if (String(r.getCell(2).value ?? "").startsWith("Last year's corporation tax")) row = r; });
        ok(row && row.getCell(1).value === "2110" && row.getCell(3).value === 5000, "…and it's in the Excel download");
      }
      ok((await view(y29.U, { method: "PATCH", body: JSON.stringify({ ctAuto: false }) })).status === 403, "view-only can't switch it off");
      await a(y29.U, { method: "PATCH", body: JSON.stringify({ ctAuto: false }) });
      g29 = await json(await a(y29.U));
      ok(!g29.grid.auto?.length && g29.plSettings.ctAuto === false, "switched off, it isn't paid");
      await a(y29.U, { method: "PATCH", body: JSON.stringify({ ctAuto: true }) });
      const typedCt = await db.projectionLine.create({ data: { versionId: y29.ver.id, section: "tax", dir: "out", nominalCode: "2110", name: "ZZ CT typed", vat: false, amounts: JSON.stringify(at(30, 4000)), sortOrder: 9 } });
      g29 = await json(await a(y29.U));
      ok(!g29.grid.auto?.length && g29.ct.typed === true, "a typed line on 2110 stops it, so it's never paid twice");
      await db.projectionLine.delete({ where: { id: typedCt.id } });

      // losses brought forward
      ok((await a(y29.U, { method: "PATCH", body: JSON.stringify({ lossesBrought: -5 }) })).status === 400, "losses brought forward can't be below £0");
      await a(y29.U, { method: "PATCH", body: JSON.stringify({ lossesBrought: 10000 }) });
      g29 = await json(await a(y29.U));
      const c29 = g29.pl.all.ct;
      ok(c29.taxable === 5200 && c29.lossIn === 10000 && c29.lossUsed === 5200 && c29.tax === 0 && c29.lossOut === 4800 && g29.pl.all.afterTax === 5200, "losses brought forward come off the profit (52 weeks in the year), and what's left is carried on");
      const y30 = await mkYear("2030-03-31", "2029-04-02");
      await a(y30.U, { method: "PATCH", body: JSON.stringify({ followOn: true }) });
      let g30 = await json(await a(y30.U));
      ok(g30.plSettings.lossesBrought === 4800 && g30.pl.all.ct.lossIn === 4800 && g30.pl.all.ct.lossUsed === 4800 && g30.pl.all.ct.tax === 76 && g30.pl.all.ct.lossOut === 0, "a year that follows on takes the year before's losses carried forward (tax only on the £400 left)");
      ok((await a(y30.U, { method: "PATCH", body: JSON.stringify({ lossesBrought: 1 }) })).status === 400, "…and they can't be typed while it follows on");

      // the main version
      const cpy = await json(await a(`${y29.U}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ V2 what-if" }) }));
      await db.projectionVersion.update({ where: { id: cpy.versionId }, data: { openingBalance: 99999 } });
      let lst = (await json(await a("/api/finance/projections"))).projections.find(p => p.id === y29.p.id);
      ok(lst.mainId === cpy.versionId && lst.mainMarked === false, "until one is marked, the newest version is the main one");
      g30 = await json(await a(y30.U));
      ok(g30.follow.on?.versionId === cpy.versionId, "…and the year after follows it");
      ok((await view(y29.U, { method: "PATCH", body: JSON.stringify({ makeMain: true }) })).status === 403, "view-only can't choose the main version");
      await a(y29.U, { method: "PATCH", body: JSON.stringify({ makeMain: true }) });
      lst = (await json(await a("/api/finance/projections"))).projections.find(p => p.id === y29.p.id);
      g30 = await json(await a(y30.U));
      const grp29 = await json(await a("/api/finance/projections/group?yearEnd=2029-03-31"));
      ok(lst.mainId === y29.ver.id && lst.mainMarked && (await json(await a(y29.U))).main === true && (await json(await a(`/api/finance/projections/versions/${cpy.versionId}`))).main === false, "Make main marks a version as the main one");
      ok(g30.follow.on?.versionId === y29.ver.id && grp29.companies.find(c => c.entityId === holder.id)?.versionId === y29.ver.id, "the year after and the whole group use the main version, not the newest");
      await a(y29.U, { method: "DELETE" });
      ok((await db.projection.findUnique({ where: { id: y29.p.id } }))?.mainVersionId === null, "deleting the main version goes back to the newest");
      // put y29's own version back as the one to work with: use the copy from here on
      const V29 = `/api/finance/projections/versions/${cpy.versionId}`;

      // inter-company lines
      const other = await db.entity.create({ data: { name: "ZZ Example Workshop Ltd" } });
      made.entities.push(other.id);
      const feeLine = (await json(await a(V29))).lines.find(l => l.name === "ZZ Fees");
      ok((await a(`${V29}/lines/${feeLine.id}`, { method: "PATCH", body: JSON.stringify({ otherEntityId: holder.id }) })).status === 400 && (await a(`${V29}/lines/${feeLine.id}`, { method: "PATCH", body: JSON.stringify({ otherEntityId: rental.id }) })).status === 400, "a line can't be marked as money with its own company or part");
      ok((await a(`${V29}/lines/${feeLine.id}`, { method: "PATCH", body: JSON.stringify({ otherEntityId: other.id }) })).status === 200, "a line can be marked as money from another group company");
      const gi = await json(await a("/api/finance/projections/group?yearEnd=2029-03-31"));
      const own = gi.summary.find(c => c.entityId === holder.id);
      ok(own.sales === 5200 && gi.pl.sections[0].total === Math.round((gi.summary.reduce((t, c) => t + c.sales, 0) - 5200) * 100) / 100 && gi.pl.ct.tax === Math.round(gi.summary.reduce((t, c) => t + c.tax, 0) * 100) / 100, "the group's sales leave it out, while each company's own figures and tax stay");
      const pair = gi.inter.find(p => p.from === other.id && p.to === holder.id);
      ok(pair && pair.got === 5300 && pair.paid === 0 && pair.matches === false, "…and a one-sided inter-company line is flagged");
      const cp2 = await json(await a(`${V29}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ V3" }) }));
      ok((await json(await a(`/api/finance/projections/versions/${cp2.versionId}`))).lines.find(l => l.name === "ZZ Fees")?.otherEntityId === other.id, "Save as new version keeps it");
      await a(`/api/finance/projections/versions/${cp2.versionId}`, { method: "DELETE" });

      // group relief and inter-company pairs, on their own
      const G = await import("../lib/projectionsGroupAccounts.ts");
      const m12 = n => Array(12).fill(n);
      const plOf = (taxable, tax) => ({ sections: [{ key: "sales", rows: [], months: m12(0), total: 0 }, { key: "cos", rows: [], months: m12(0), total: 0 }, { key: "overheads", rows: [], months: m12(0), total: 0 }], extras: [], gross: m12(0), grossTotal: 0, net: m12(0), netTotal: taxable, ct: { taxable, tax, associated: 1, lossIn: 0, lossUsed: 0, lossOut: Math.max(0, -taxable) }, afterTax: taxable - tax });
      const co = (id, taxable, tax) => ({ entityId: id, name: `C${id}`, label: "V1", versionId: id, pl: plOf(taxable, tax), bs: {} });
      const rl = G.groupRelief([co(1, 40000, 7600), co(2, -30000, 0), co(3, 10000, 1900)]);
      ok(rl.available === 30000 && rl.used.length === 1 && rl.used[0].entityId === 1 && rl.used[0].set === 30000 && rl.used[0].taxAfter === 1900 && rl.saving === 5700 && rl.left === 0, "(on its own) group relief sets a loss against the biggest profit first");
      ok(G.groupRelief([co(1, 1000, 190)]).available === 0, "(on its own) no losses, no relief");
      const pr = G.interPairs([{ from: 1, to: 2, amount: 500, saidBy: 1 }, { from: 1, to: 2, amount: 500, saidBy: 2 }, { from: 2, to: 1, amount: 50, saidBy: 2 }], new Map([[1, "A"], [2, "B"]]));
      ok(pr.find(p => p.from === 1).matches === true && pr.find(p => p.from === 2).matches === false, "(on its own) both sides agreeing match; one side alone doesn't");

      // the Monday warning
      const AL = await import("../lib/projectionsAlertsCore.ts");
      const base = { company: "ZZ Co", label: "V1", versionId: 1, dates: ["2026-12-07", "2026-12-14", "2026-12-21"], fromBank: false };
      ok(AL.alertItems([{ ...base, warnBelow: 1000, drift: 0, closing: [5000, 800, 2000], fromWeek: 0, actual: null }])[0]?.kind === "low", "(on its own) cash going below the warning level is flagged");
      ok(AL.alertItems([{ ...base, warnBelow: 0, drift: 0, closing: [-100, 800, 2000], fromWeek: 1, actual: null }]).length === 0, "(on its own) only from this week on");
      const dr = AL.alertItems([{ ...base, warnBelow: 0, drift: 5000, closing: [1, 1, 1], fromWeek: 0, actual: { weeks: 10, through: "2026-12-07", projectedNet: 20000, actualNet: 12000 } }]);
      ok(dr.length === 1 && dr[0].kind === "drift" && dr[0].text.includes("£8,000 worse"), "(on its own) real money further out than the alert level is flagged");
      ok(AL.alertItems([{ ...base, warnBelow: 0, drift: 0, closing: [1, 1, 1], fromWeek: 0, actual: { weeks: 10, through: null, projectedNet: 20000, actualNet: 0 } }]).length === 0, "(on its own) an alert level of 0 is off");
      const p27id = (await db.projectionVersion.findUnique({ where: { id: Number(V.split("/").pop()) } })).projectionId;
      await db.projectionVersion.updateMany({ where: { projectionId: p27id }, data: { warnBelow: 1e9 } });
      const alr = await view("/api/finance/projections/alerts");
      const items = (await json(alr)).items;
      ok(alr.status === 200 && items.some(i => i.kind === "low" && i.company.includes("ZZ Example Projections")), "what Monday's warning would say: the company in this year below its level (view-only too)");
      ok((await f("/api/finance/projections/alerts")).status === 403, "freelancers can't see it");
      await db.projectionVersion.updateMany({ where: { projectionId: p27id }, data: { warnBelow: 0 } });
      ok((await a(V, { method: "PATCH", body: JSON.stringify({ alertDrift: -1 }) })).status === 400 && (await a(V, { method: "PATCH", body: JSON.stringify({ alertDrift: 2500 }) })).status === 200 && (await json(await a(`${V}/actuals`))).alertDrift === 2500, "the year's alert level can be set");
      // years at a glance
      const yg = await json(await view(`/api/finance/projections/years?entityId=${holder.id}`));
      ok(yg.years?.length >= 3 && yg.years.map(y => y.yearEnd).join() === [...yg.years.map(y => y.yearEnd)].sort().join() && yg.years.find(y => y.yearEnd === "2030-03-31")?.followsOn && yg.years.every(y => y.balances), "years at a glance: each year's main version, oldest first");
      ok((await f(`/api/finance/projections/years?entityId=${holder.id}`)).status === 403, "…freelancers can't");

      // signing off a version locks it (admins only)
      ok((await pj(V29, { method: "PATCH", body: JSON.stringify({ signOff: true }) })).status === 403 && (await view(V29, { method: "PATCH", body: JSON.stringify({ signOff: true }) })).status === 403, "only an admin can sign a version off");
      ok((await a(V29, { method: "PATCH", body: JSON.stringify({ signOff: true, note: "ZZ Sent to the bank" }) })).status === 200, "an admin signs it off");
      const sg = await json(await pj(V29));
      ok(sg.signed?.note === "ZZ Sent to the bank" && sg.signed.by && sg.canEdit === false && sg.mayEdit === true, "…it opens read-only, with who and when");
      const fee29 = sg.lines.find(l => l.name === "ZZ Fees");
      ok((await pj(`${V29}/lines/${fee29.id}`, { method: "PATCH", body: JSON.stringify({ week: 1, amount: 5 }) })).status === 409 && (await pj(`${V29}/lines`, { method: "POST", body: JSON.stringify({ section: "income", name: "ZZ x", nominalCode: "4000" }) })).status === 409, "…its lines can't change");
      ok((await pj(V29, { method: "PATCH", body: JSON.stringify({ openingBalance: 1 }) })).status === 409 && (await a(V29, { method: "DELETE" })).status === 409, "…nor its settings, and it can't be deleted");
      ok((await pj(V29, { method: "PATCH", body: JSON.stringify({ label: "ZZ V2 agreed" }) })).status === 200, "…but it can be renamed");
      const cs = await json(await pj(`${V29}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ After sign-off" }) }));
      const CS = `/api/finance/projections/versions/${cs.versionId}`;
      ok(cs.versionId && !(await json(await pj(CS))).signed && (await pj(CS, { method: "PATCH", body: JSON.stringify({ startBalances: { ct: 1 } }) })).status === 409 && (await pj(CS, { method: "PATCH", body: JSON.stringify({ ctAuto: false }) })).status === 409, "a copy isn't signed off, but the year's shared figures stay locked");
      ok((await pj(CS, { method: "PATCH", body: JSON.stringify({ openingBalance: 123 }) })).status === 200 && (await pj(CS, { method: "PATCH", body: JSON.stringify({ alertDrift: 500 }) })).status === 200, "…its own figures and the alert level can change");
      ok((await json(await a("/api/finance/projections"))).projections.find(p => p.id === y29.p.id).versions.find(x => x.id === cpy.versionId)?.signed === true, "the list shows it's signed off");
      await a(`/api/finance/projections/versions/${y30.ver.id}`, { method: "PATCH", body: JSON.stringify({ signOff: true }) });
      const g30s = await json(await a(y30.U));
      ok(!g30s.follow.on && g30s.plSettings.lossesBrought === 4800, "signing off a year that follows on fixes its starting figures (the year before can't move it)");
      await a(y30.U, { method: "PATCH", body: JSON.stringify({ signOff: false }) });
      ok((await pj(V29, { method: "PATCH", body: JSON.stringify({ signOff: false }) })).status === 403 && (await a(V29, { method: "PATCH", body: JSON.stringify({ signOff: false }) })).status === 200 && (await pj(`${V29}/lines/${fee29.id}`, { method: "PATCH", body: JSON.stringify({ week: 1, amount: 5 }) })).status === 200, "an admin unlocks it, and it can change again");
      await a(CS, { method: "DELETE" });

      // quarterly reviews (on the year to 31 Mar 2027, whose first two quarters are over)
      const RQ = await import("../lib/projectionsReviewCore.ts");
      const qs = RQ.quartersOf("2027-03-31");
      ok(qs[0].start === "2026-04-01" && qs[0].end === "2026-06-30" && qs[1].end === "2026-09-30" && qs[3].start === "2027-01-01" && qs[3].end === "2027-03-31", "(on its own) the four quarters of the year");
      ok(RQ.endedRecently("2027-03-31", "2026-10-15").map(q => q.quarter).join() === "2" && !RQ.endedRecently("2027-03-31", "2026-12-13").length, "(on its own) quarters that ended in the last 45 days");
      const qo = RQ.quarterOnly({ totals: { projIn: 300, projOut: 100, actIn: 250, actOut: 90 }, rows: [{ dir: "in", code: "4000", projected: 300, actual: 250 }] }, { totals: { projIn: 100, projOut: 40, actIn: 120, actOut: 30 }, rows: [{ dir: "in", code: "4000", projected: 100, actual: 120 }] });
      ok(qo.totals.projIn === 200 && qo.totals.actIn === 130 && qo.rows[0].diff === -70, "(on its own) the quarter alone is the reading to its end less the reading to its start");
      ok(RQ.wrap("aa bb cc", 5).join("|") === "aa bb|cc", "(on its own) comments wrap for the PDF");
      const RV27 = "/api/finance/projections/reviews";
      ok((await a(RV27, { method: "POST", body: JSON.stringify({ projectionId: p27id, quarter: 4 }) })).status === 400 && (await view(RV27, { method: "POST", body: JSON.stringify({ projectionId: p27id, quarter: 2 }) })).status === 403, "a review is for a quarter that's over, by someone with edit access");
      const rv1 = await json(await pj(RV27, { method: "POST", body: JSON.stringify({ projectionId: p27id, quarter: 2 }) }));
      ok(rv1.id && (await json(await pj(RV27, { method: "POST", body: JSON.stringify({ projectionId: p27id, quarter: 2 }) }))).id === rv1.id, "starting a review, and not twice for a quarter");
      const R1 = `${RV27}/${rv1.id}`;
      let g1 = await json(await view(R1));
      ok(g1.figures?.start === "2026-07-01" && g1.figures.end === "2026-09-30" && g1.figures.quarterTotals && g1.figures.yearTotals && g1.figures.reforecast?.after && g1.canEdit === false, "the review's figures: the quarter, the year so far, the re-forecast (view-only can read it)");
      ok((await pj(R1, { method: "PATCH", body: JSON.stringify({ summary: "ZZ A quiet quarter", actions: "ZZ Chase the fees", note: { key: "in|4000", text: "ZZ Late show" } }) })).status === 200 && (await pj(R1, { method: "PATCH", body: JSON.stringify({ note: { key: "bad", text: "x" } }) })).status === 400, "comments, and a comment per Sage code");
      ok((await pj(R1, { method: "PATCH", body: JSON.stringify({ refresh: true }) })).status === 200, "the figures can be worked out again while it's a draft");
      g1 = await json(await pj(R1));
      ok(g1.summary === "ZZ A quiet quarter" && g1.notes["in|4000"] === "ZZ Late show" && g1.canEdit, "…and the comments stay");
      ok((await pj(R1, { method: "PATCH", body: JSON.stringify({ signOff: true }) })).status === 403 && (await a(R1, { method: "PATCH", body: JSON.stringify({ signOff: true }) })).status === 200, "only an admin signs a review off");
      ok((await pj(R1, { method: "PATCH", body: JSON.stringify({ summary: "x" }) })).status === 409 && (await pj(R1, { method: "DELETE" })).status === 409 && (await json(await pj(R1))).signed?.by, "a signed-off review is fixed");
      const pdfR = await view(`${R1}/pdf`);
      ok(pdfR.status === 200 && (pdfR.headers.get("content-type") ?? "").includes("pdf") && (await pdfR.arrayBuffer()).byteLength > 2000, "the review pack downloads as a PDF");
      const lq = await json(await view(`${RV27}?projectionId=${p27id}`));
      ok(lq.quarters.length === 4 && lq.quarters[1].review?.signed && lq.quarters[0].ended && !lq.quarters[3].ended && !lq.quarters[0].review, "the year's quarters and their reviews");
      ok((await f(`${RV27}?projectionId=${p27id}`)).status === 403 && (await f(R1)).status === 403, "freelancers can't see reviews");
      await a(R1, { method: "PATCH", body: JSON.stringify({ signOff: false }) });
      ok((await pj(R1, { method: "DELETE" })).status === 200, "a draft can be deleted");
      await db.projectionReview.deleteMany({ where: { projectionId: p27id } });

      // the group review pack for a quarter (14 Dec 2026)
      ok(RQ.cashAt(["2026-06-22", "2026-06-29", "2026-07-06"], [10, 20, 30], 5, "2026-06-30") === 20 && RQ.cashAt(["2026-07-06"], [30], 5, "2026-06-30") === 5, "(on its own) the cash at a quarter end: the last week starting by then");
      ok(RQ.lowestAfter(["2026-06-29", "2026-07-06", "2026-07-13"], [-50, 10, 5], "2026-06-30").amount === 5 && RQ.lowestAfter(["2026-06-29"], [1], "2026-06-30") === null, "(on its own) the lowest point after the quarter end");
      const rvp = await json(await pj(RV27, { method: "POST", body: JSON.stringify({ projectionId: p27id, quarter: 2 }) }));
      await pj(`${RV27}/${rvp.id}`, { method: "PATCH", body: JSON.stringify({ summary: "ZZ Pack comment", actions: "ZZ Pack action" }) });
      const GP = "/api/finance/projections/group/pack?yearEnd=2027-03-31";
      const gpk = await view(`${GP}&quarter=2`);
      ok(gpk.status === 200 && (gpk.headers.get("content-type") ?? "").includes("pdf") && (await gpk.arrayBuffer()).byteLength > 3000, "the group review pack for an ended quarter downloads as a PDF (view-only can)");
      ok((await view(`${GP}&quarter=4`)).status === 400 && (await view(`${GP}&quarter=9`)).status === 400 && (await view("/api/finance/projections/group/pack?yearEnd=x&quarter=2")).status === 400, "…not for a quarter that isn't over, or isn't one");
      ok((await f(`${GP}&quarter=2`)).status === 403, "…freelancers can't");
      await db.projectionReview.deleteMany({ where: { projectionId: p27id } });

      // branded reports (14 Dec 2026)
      const BR = await import("../lib/projectionsBrandCore.ts");
      const { readFileSync: rf } = await import("fs");
      const png = BR.imageSize(new Uint8Array(rf("public/email/psg-logo.png")));
      ok(png?.kind === "PNG" && png.w === 420 && png.h === 270, "(on its own) a PNG logo's size is read from its bytes");
      const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 50, 0, 120, 3, 0, 0, 0]);
      ok(BR.imageSize(jpg)?.kind === "JPEG" && BR.imageSize(jpg).w === 120 && BR.imageSize(jpg).h === 50 && BR.imageSize(new Uint8Array([60, 115, 118, 103])) === null, "(on its own) …a JPEG's too; anything else (an SVG) prints without a logo");
      const sb = BR.spaceBrand("ZZ Space", { "--tws-night": "#1f2226", "--tws-accent": "#c2410c", "--tws-tint": "#e8e3da", "--tws-accent-ink": "#7a2a08" });
      ok(sb.band.join() === "31,34,38" && sb.rule.join() === "194,65,12" && BR.PSG_BRAND.band.join() === "0,12,59", "(on its own) a company space prints in its own colours, everything else in PSG's navy and blue");
      const pdfText = async u => { const r = await view(u); return { status: r.status, t: Buffer.from(await r.arrayBuffer()).toString("latin1") }; };
      const hasImg = t => /\/Subtype\s*\/Image/.test(t);
      ok(BR.brandKind({ id: 1, bankWithId: null, spaceKind: null, hasSpace: false }, 1, { color: "#123456", logo: true }) === "psg"
        && BR.brandKind({ id: 2, bankWithId: 1, spaceKind: null, hasSpace: false }, 1, { color: "#123456", logo: true }) === "psg"
        && BR.brandKind({ id: 3, bankWithId: null, spaceKind: "apps", hasSpace: true }, 1, { color: "#123456", logo: true }) === "psg"
        && BR.brandKind({ id: 4, bankWithId: null, spaceKind: "rentals", hasSpace: true }, 1, { color: null, logo: false }) === "psg", "(on its own) PSG, companies banking through it, and its Rentals & Crew and Apps spaces print in PSG's look");
      ok(BR.brandKind({ id: 5, bankWithId: null, spaceKind: "workshop", hasSpace: true }, 1, { color: "#c2410c", logo: false }) === "own"
        && BR.brandKind({ id: 6, bankWithId: null, spaceKind: null, hasSpace: false }, 1, { color: null, logo: true }) === "own"
        && BR.brandKind({ id: 7, bankWithId: null, spaceKind: null, hasSpace: false }, null, { color: null, logo: false }) === "plain"
        && BR.plainBrand("ZZ Co").name === "ZZ Co", "(on its own) other companies print in their own look, or plain grey with their own name when they have none");
      let gp1 = await pdfText(`${GP}&quarter=2`), vp1 = await pdfText(`${V}/pdf`);
      ok(gp1.status === 200 && hasImg(gp1.t) && gp1.t.includes("Production Solutions Group") && vp1.status === 200 && !hasImg(vp1.t) && vp1.t.includes("ZZ Example Projections Ltd") && vp1.t.includes("confidential"), "a company with no logo or colour: plain, with its own name; the group pack in PSG's look");
      await db.entity.update({ where: { id: holder.id }, data: { color: "#c2410c", logoData: rf("public/email/tws-logo.png").toString("base64"), logoMime: "image/png" } });
      vp1 = await pdfText(`${V}/pdf`); gp1 = await pdfText(`${GP}&quarter=2`);
      ok(hasImg(vp1.t) && vp1.t.includes("ZZ Example Projections Ltd") && (gp1.t.match(/\/Subtype\s*\/Image/g) ?? []).length >= 2, "with its logo and colour set, its reports carry them, and its page of the group pack too");
      await db.entity.update({ where: { id: holder.id }, data: { color: null, logoData: null, logoMime: null } });

      // rolling 12 months (14 Dec 2026)
      const RO = await import("../lib/projectionsRollingCore.ts");
      ok(RO.mondayOf("2026-12-13") === "2026-12-07" && RO.mondayOf("2026-12-14") === "2026-12-14", "(on its own) the Monday on or before a day");
      const wk = (start, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(start + "T00:00:00Z") + i * 7 * 86400000).toISOString().slice(0, 10));
      const yA = { yearEnd: "2027-03-31", label: "A", followsOn: false, dates: wk("2026-03-30", 53), opening: 1000 };
      yA.inYear = yA.dates.map((d, i) => i).filter(i => i < 52); yA.moneyIn = yA.dates.map(() => 100); yA.moneyOut = yA.dates.map(() => 50); yA.closing = yA.dates.map((_, i) => 1000 + 50 * (i + 1));
      const yB = { yearEnd: "2028-03-31", label: "B", followsOn: true, dates: wk("2027-03-29", 53), opening: yA.closing[51] };
      yB.inYear = yB.dates.map((d, i) => i).filter(i => i < 52); yB.moneyIn = yB.dates.map(() => 10); yB.moneyOut = yB.dates.map(() => 200); yB.closing = yB.dates.map((_, i) => yB.opening - 190 * (i + 1));
      const ro = RO.rolling([yB, yA], "2026-12-07");
      ok(ro.weeks.length === 52 && ro.weeks[0].date === "2026-12-07" && ro.start === yA.closing[35] && ro.weeks.at(-1).yearEnd === "2028-03-31", "(on its own) 52 weeks from this week, starting from last week's cash and running into next year");
      ok(ro.weeks.filter(w => w.date === "2027-03-29").length === 1 && ro.weeks.find(w => w.date === "2027-03-29").yearEnd === "2028-03-31" && !ro.jumps.length && !ro.stopsAfter, "(on its own) a week both years have counts once, in the year it belongs to; a year that follows on joins without a jump");
      ok(ro.lowest.amount === ro.weeks.at(-1).closing && ro.belowZero.weeks === ro.weeks.filter(w => w.closing < 0).length && ro.months[0].month === "2026-12" && ro.months.reduce((t, m) => t + m.in, 0) === ro.weeks.reduce((t, w) => t + w.in, 0), "(on its own) the lowest point, weeks below £0 and months add up");
      const ro2 = RO.rolling([yA, { ...yB, followsOn: false, opening: 0, closing: yB.closing.map(c => c - yB.opening) }], "2026-12-07");
      ok(ro2.jumps.length === 1 && ro2.jumps[0].yearEnd === "2028-03-31" && ro2.jumps[0].now === 0, "(on its own) a next year with its own starting cash is pointed out");
      const ro3 = RO.rolling([yA], "2026-12-07");
      ok(ro3.weeks.length === 17 && ro3.stopsAfter === "2027-03-31", "(on its own) with no next year it stops at this year's end and says so");
      const sum2 = RO.addRolling([ro, ro3]);
      ok(sum2.weeks.length === 52 && sum2.start === ro.start + ro3.start && sum2.weeks[0].closing === ro.weeks[0].closing + ro3.weeks[0].closing && sum2.weeks.at(-1).closing === ro.weeks.at(-1).closing + ro3.weeks.at(-1).closing && sum2.stopsAfter === "2027-03-31", "(on its own) the whole group adds companies up by week, a company with no more weeks keeping its last cash");
      const rr = await json(await view(`/api/finance/projections/rolling?entityId=${holder.id}`));
      ok(rr.rolling?.weeks?.length > 0 && rr.from && rr.years?.length >= 1, "a company's next 12 months (view-only can)");
      const rg = await json(await view("/api/finance/projections/rolling?entityId=all"));
      ok(rg.rolling?.weeks?.length > 0 && Array.isArray(rg.companies), "…and the whole group's");
      ok((await f(`/api/finance/projections/rolling?entityId=${holder.id}`)).status === 403 && (await view("/api/finance/projections/rolling?entityId=x")).status === 400, "…freelancers can't, and it needs a company");

      // the roll-in sum and real weeks in the cash, on their own
      const RI = await import("../lib/projectionsRollInCore.ts");
      const d4 = ["2026-04-06", "2026-04-13", "2026-04-20", "2026-04-27"];
      const ri = RI.rollIn(d4, 2, [
        { id: 1, section: "income", code: "4000", rule: "typed", amounts: [100, 100, 100, 100], sortOrder: 1 },
        { id: 2, section: "income", code: "4000", rule: "typed", amounts: [50, 50, 50, 50], sortOrder: 2 },
        { id: 3, section: "overhead", code: "7100", rule: "repeat", amounts: [10, 10, 10, 10], sortOrder: 3 },
        { id: 4, section: "tax", code: "2202", rule: "typed", amounts: [0, 0, 0, 0], sortOrder: 4 },
        { id: 5, section: "cost_of_sales", code: "5000", rule: "percent", amounts: [0, 0, 5, 5], sortOrder: 5 },
      ], [
        { date: "2026-04-07", dir: "in", amount: 300, code: "4000", source: "wise" },
        { date: "2026-04-14", dir: "out", amount: 80, code: "2202", source: "wise" },
        { date: "2026-04-15", dir: "in", amount: 20, code: "2202", source: "wise" },
        { date: "2026-04-08", dir: "in", amount: 40, code: null, source: "wise" },
        { date: "2026-04-16", dir: "out", amount: 25, code: "7500", source: "wise" },
        { date: "2026-04-21", dir: "out", amount: 999, code: "7100", source: "wise" },
      ]);
      ok(ri.changes.get(1).join() === "300,0,100,100" && ri.changes.get(2).join() === "0,0,50,50" && ri.changes.get(3).join() === "0,0,10,10", "(on its own) roll-in: the first line on a code takes the real money; others and lines with none get £0; weeks to come stay");
      ok(ri.changes.get(4).join() === "0,60,0,0" && ri.changes.get(5).join() === "0,0,5,5", "(on its own) VAT paid less refunded goes on the 2202 line; percentage lines become typed");
      const add9 = ri.added.find(x => x.code === "9998"), add75 = ri.added.find(x => x.code === "7500");
      ok(ri.added.length === 2 && add9.section === "other_in" && !add9.vat && add9.amounts.join() === "40,0,0,0" && add75.section === "overhead" && add75.vat && ri.uncoded.in === 40, "(on its own) new lines for codes with no line, and 9998 for money not coded");
      ok(RI.sectionFor("in", "4000") === "income" && RI.sectionFor("in", "2300") === "other_in" && RI.sectionFor("out", "0050") === "investment" && RI.sectionFor("out", "2110") === "tax" && RI.sectionFor("out", "2300") === "debt" && RI.sectionFor("out", "5000") === "cost_of_sales", "(on its own) the section for a new line");
      const CG = await import("../lib/projectionsCash.ts");
      const set = { firstWeek: "2026-04-06", weeks: 20, openingBalance: 0, openingVat: 1000, vatWorked: true, vatStagger: 1 };
      const vl = [{ id: 1, section: "tax", dir: "out", nominalCode: "2202", vat: false, rule: "typed", ruleData: null, amounts: Array.from({ length: 20 }, (_, i) => (i === 8 ? 900 : i === 12 ? 500 : 0)) }];
      const g0 = CG.cashGrid(set, vl), gR = CG.cashGrid({ ...set, actualWeeks: 10 }, vl);
      const tax = g => g.sections.find(x => x.section === "tax").amounts;
      ok(tax(g0)[8] === 1000 && tax(g0)[12] === 0 && g0.lines[0].replaced, "(on its own) normally the worked-out VAT is paid and a typed VAT line is left out");
      ok(tax(gR)[8] === 900 && tax(gR)[12] === 0 && gR.vat.amounts[8] === 0 && gR.vat.quarters[0].actual && !gR.lines[0].replaced, "(on its own) in real weeks the VAT really paid counts instead");

      await db.projection.deleteMany({ where: { id: { in: [y29.p.id, y30.p.id] } } });
    }

    // ── Extras: PDF ──────────────────────────────────────────────────────────
    {
      const r = await view(`${V}/pdf`);
      const b = new Uint8Array(await r.arrayBuffer());
      const head = new TextDecoder("latin1").decode(b.slice(0, 5));
      ok(r.status === 200 && r.headers.get("content-type") === "application/pdf" && head === "%PDF-" && b.length > 5000, "a version downloads as a PDF (view-only too)");
      ok((await f(`${V}/pdf`)).status === 403 && (await a("/api/finance/projections/versions/99999999/pdf")).status === 404, "freelancers can't; a missing version is a 404");
    }

    // ── Stage 7: compare versions ────────────────────────────────────────────
    {
      const CMP = (x, y) => `/api/finance/projections/compare?a=${x}&b=${y}`;
      const vid = Number(V.split("/").pop());
      let r7 = await a(`${V}/copy`, { method: "POST", body: JSON.stringify({ label: "ZZ Compare copy" }) });
      const cid = (await json(r7)).versionId;
      const CV = `/api/finance/projections/versions/${cid}`;
      let c7 = await json(await view(CMP(vid, cid)));
      ok(c7.rows.length > 0 && c7.rows.every(r => r.diff === 0) && c7.biggestGap === null && c7.a.yearEnd === c7.b.yearEnd && c7.closingA.join() === c7.closingB.join(), "a copy compares as the same (view-only can compare)");
      r7 = await a(`${CV}/lines`, { method: "POST", body: JSON.stringify({ section: "overhead", name: "ZZ Example storage", nominalCode: "7100" }) });
      const sid = (await json(r7)).id;
      await a(`${CV}/lines/${sid}`, { method: "PATCH", body: JSON.stringify({ amounts: [0, 1000, 0, 0] }) });
      c7 = await json(await a(CMP(vid, cid)));
      const row = c7.rows.find(r => r.nominalCode === "7100" && r.diff !== 0);
      ok(row && row.diff > 0 && row.names.includes("ZZ Example storage") && row.codeName && c7.rows[0].diff !== undefined, "an added line shows under its Sage code with the difference");
      ok(c7.b.moneyOut > c7.a.moneyOut && c7.b.yearEnd < c7.a.yearEnd && c7.biggestGap && c7.biggestGap.diff < 0 && typeof c7.a.profit === "number" && c7.b.profit < c7.a.profit, "the summary, the biggest gap and P&L profit move with it");
      // the downloads carry Actual so far, Purchase tests and Compare too
      {
        const sheets = async (u) => { const wb3 = new ExcelJS.Workbook(); await wb3.xlsx.load(Buffer.from(await (await view(u)).arrayBuffer())); return wb3; };
        let wb3 = await sheets(`${CV}/export`);
        const names3 = wb3.worksheets.map(w => w.name);
        ok(names3.includes("Actual so far by month") && names3.includes("Actual so far by Sage code"), "the Excel file has the Actual so far sheets");
        const cmpSheet = wb3.worksheets.find(w => w.name.startsWith("Compared with"));
        const cmpText = JSON.stringify(cmpSheet?.getSheetValues() ?? []);
        ok(cmpSheet && cmpText.includes("7100") && cmpText.includes("Lowest point"), "…and is compared with the version saved before it, by Sage code");
        ok(!JSON.stringify(wb3.worksheets.slice(3).map(w => w.getSheetValues())).match(/31234|24000/), "…with no one's pay in the extra sheets");
        wb3 = await sheets(`${V}/export?compare=${cid}`);
        ok(wb3.worksheets.some(w => w.name === "Compared with ZZ Compare copy"), "?compare picks the version to compare with");
        wb3 = await sheets(`${V}/export?compare=99999999`);
        ok(!wb3.worksheets.some(w => w.name.startsWith("Compared with")), "a version from another year (or gone) isn't compared");
        const ideaR = await a(`${CV}/ideas`, { method: "POST", body: JSON.stringify({ name: "ZZ Example van", nominalCode: "0050", price: 12000, way: "once", week: 2 }) });
        wb3 = await sheets(`${CV}/export`);
        const pt = wb3.getWorksheet("Purchase tests");
        ok(ideaR.status === 200 && pt && JSON.stringify(pt.getSheetValues()).includes("ZZ Example van") && JSON.stringify(pt.getSheetValues()).includes("As it is"), "a version with purchase tests gets a Purchase tests sheet");
        const pdf = await view(`${CV}/pdf?compare=${vid}`);
        const pb = new Uint8Array(await pdf.arrayBuffer());
        ok(pdf.status === 200 && pb.length > 8000, "the PDF downloads with the extra pages");
      }
      ok((await a(CMP(vid, vid))).status === 400 && (await a(CMP(vid, 99999999))).status === 404 && (await f(CMP(vid, cid))).status === 403 && (await a(CMP("x", cid))).status === 400, "two different versions are needed, and freelancers can't compare");
      await a(CV, { method: "DELETE" });
    }

    // ── A year following on from the year before ───────────────────────────
    {
      const p27 = v1.projectionId;
      const top27 = await db.projectionVersion.findFirst({ where: { projectionId: p27 }, orderBy: { number: "desc" } });
      const T27 = `/api/finance/projections/versions/${top27.id}`;
      const p28 = await db.projection.create({ data: { entityId: holder.id, yearEnd: new Date("2028-03-31T00:00:00Z") } });
      const v28 = await db.projectionVersion.create({ data: { projectionId: p28.id, number: 1, label: "ZZ 2028", firstWeek: new Date("2027-03-29T00:00:00Z"), weeks: 4, createdById: admin.id, openingBalance: 123, openingVat: 0, weekNotes: "[]" } });
      await db.projectionLine.create({ data: { versionId: v28.id, section: "income", dir: "in", nominalCode: "4000", name: "ZZ Sales 28", vat: false, amounts: JSON.stringify([100, 100, 100, 100]), sortOrder: 1 } });
      const F = `/api/finance/projections/versions/${v28.id}`;
      let y28 = await json(await a(F));
      ok(y28.follow?.on === null && y28.follow.can?.yearEnd === "2027-03-31" && y28.settings.openingBalance === 123, "a later year offers to start from the year before");
      ok((await a(T27)).status === 200 && (await json(await a(T27))).follow.can === null, "the first year has nothing to follow on from");
      ok((await a(T27, { method: "PATCH", body: JSON.stringify({ followOn: true }) })).status === 400, "…so it can't be set to");
      ok((await view(F, { method: "PATCH", body: JSON.stringify({ followOn: true }) })).status === 403, "view-only can't change it");
      r = await a(F, { method: "PATCH", body: JSON.stringify({ followOn: true }) });
      const y27 = await json(await a(T27));
      y28 = await json(await a(F));
      const end27 = Object.fromEntries(y27.bs.rows.map(x => [x.group, x.end]));
      const start28 = Object.fromEntries(y28.bs.rows.map(x => [x.group, x.start]));
      ok(r.status === 200 && y28.follow.on?.versionId === top27.id && y28.settings.openingBalance === y27.bs.cash.end && y28.settings.openingVat === end27.vat, "following on: cash and VAT owed at the start are the year before's year-end figures");
      ok(["fixed", "debtors", "creditors", "loans", "capital"].every(g => start28[g] === end27[g]) && Math.abs(start28.reserves - end27.reserves) < 0.02 && y28.bs.cash.start === y27.bs.cash.end, "…and last year end's balance sheet is the year before's closing one");
      ok((await a(F, { method: "PATCH", body: JSON.stringify({ openingBalance: 5 }) })).status === 400 && (await a(F, { method: "PATCH", body: JSON.stringify({ startBalances: { fixed: 1 } }) })).status === 400, "while it follows on, its starting figures can't be typed");
      await a(T27, { method: "PATCH", body: JSON.stringify({ openingBalance: y27.settings.openingBalance + 1000 }) });
      const moved = await json(await a(F));
      ok(moved.settings.openingBalance === Math.round((y27.bs.cash.end + 1000) * 100) / 100, "a change to the year before carries on into this year");
      await a(T27, { method: "PATCH", body: JSON.stringify({ openingBalance: y27.settings.openingBalance }) });
      const g28 = await json(await a(`/api/finance/projections/group?yearEnd=2028-03-31`));
      ok(g28.companies?.find(c => c.entityId === holder.id)?.opening === y27.bs.cash.end, "the whole-group view uses the followed start too");
      r = await a(F, { method: "PATCH", body: JSON.stringify({ followOn: false }) });
      y28 = await json(await a(F));
      ok(r.status === 200 && y28.follow.on === null && y28.settings.openingBalance === y27.bs.cash.end && y28.plSettings.startSource.includes("31 Mar 2027") && y28.plSettings.start.fixed === end27.fixed, "'Type my own': today's followed figures stay, as typed ones");
      ok((await a(F, { method: "PATCH", body: JSON.stringify({ openingBalance: 5 }) })).status === 200, "…and can be changed again");
      await a(F, { method: "PATCH", body: JSON.stringify({ followOn: true }) });
      await db.projection.update({ where: { id: p28.id }, data: { yearEnd: new Date("2030-03-31T00:00:00Z") } }); // no year before any more
      const lost = await json(await a(F));
      ok(lost.follow.on === null && lost.follow.missing === true && lost.settings.openingBalance === 5, "if the year before goes, it says so and uses the figures typed here");
      await db.projection.delete({ where: { id: p28.id } });
    }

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
    await db.opportunity.deleteMany({ where: { id: { in: made.deals } } }).catch(() => {});
    // put the remembered codes back as they were
    await db.projectionCodeMatch.deleteMany({ where: { key: { in: made.keys.filter(k => !made.keysBefore.has(k)) } } }).catch(() => {});
    await db.nominalCode.deleteMany({ where: { code: "8987" } }).catch(() => {});
    for (const [key, nominalCode] of made.keysBefore) await db.projectionCodeMatch.update({ where: { key }, data: { nominalCode } }).catch(() => {});
    for (const id of made.entities) await db.entity.delete({ where: { id } }).catch(() => {});
  }
});
