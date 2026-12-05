import { run } from "./lib.mjs";

// Round 4 audit, step 2 (5 Dec 2026): money over a run of days, moving a run, and one-at-a-time work.
export default () => run("round4-money", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { jobPay, jobCharge, shiftRun } = await import("../lib/crewRun.ts");
  const { onlyOne } = await import("../lib/onlyOne.ts");
  const three = JSON.stringify([{ label: "In", date: "2026-12-08", days: 1 }, { label: "Show", date: "2026-12-09", days: 1 }, { label: "Out", date: "2026-12-10", days: 0.5 }, { label: "Paperwork", date: null, days: 0.5 }]);

  ok(jobPay({ payRate: 250, payUnit: "day", hours: null, runDays: three }) === 750, "a run is paid the day rate × its days (3 days = £750, not £250)");
  ok(jobPay({ payRate: 250, payUnit: "day", hours: null, runDays: null }) === 250, "a one-day job is paid the day rate");
  ok(jobPay({ payRate: 20, payUnit: "hour", hours: 7.5, runDays: three }) === 150, "hourly pay is the rate × hours");
  ok(jobPay({ payRate: null, payUnit: "day", hours: null, runDays: three }) === null, "no rate, no pay");
  ok(jobPay({ payRate: 250, payUnit: "day", hours: null, runDays: "not json" }) === 250, "a broken run counts as one day, not an error");
  ok(jobCharge({ chargeRate: 300, runDays: three }) === 900, "a run is charged by the day too");
  ok(jobCharge({ chargeRate: 300, runDays: null }) === 300, "a one-day job is charged once");
  ok(jobCharge({ chargeRate: null, runDays: three }) === null, "no charge rate, no charge");

  const moved = shiftRun(JSON.parse(three), 2);
  ok(moved.map(d => d.date).join(",") === "2026-12-10,2026-12-11,2026-12-12,", "moving a run shifts every dated day the same");
  ok(moved[3].date === null && moved[2].days === 0.5, "undated days stay undated, half days stay half");
  ok(shiftRun([{ label: "", date: "2026-12-31", days: 1 }], 1)[0].date === "2027-01-01", "a run moves over the year end");
  ok(shiftRun([{ label: "", date: "2027-03-28", days: 1 }], -1)[0].date === "2027-03-27", "a run moves back across the clocks changing");

  let made = 0;
  const work = () => onlyOne("t:1", async () => { await new Promise(r => setTimeout(r, 30)); made++; return "made"; }, () => "busy");
  const [a, b] = await Promise.all([work(), work()]);
  ok(made === 1 && a === "made" && b === "busy", "two at once: one does the work, the other is told it's under way");
  ok((await work()) === "made" && made === 2, "after it finishes, the next one runs");
  let threw = false;
  await onlyOne("t:2", async () => { throw new Error("x"); }, () => "busy").catch(() => { threw = true; });
  ok(threw && (await onlyOne("t:2", async () => "again", () => "busy")) === "again", "a failure doesn't leave the lock stuck");
  // Buyer's forms: answers go beside their label, never over something written, never on the wrong sheet
  const { fillWord, fillExcel } = await import("../lib/bidFill.ts");
  const JSZip = (await import("jszip")).default;
  const ExcelJS = (await import("exceljs")).default;
  const cell = t => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
  const z = new JSZip();
  z.file("word/document.xml", `<w:document><w:body><w:tbl><w:tr>${cell("")}${cell("")}${cell("Company name")}${cell("")}</w:tr></w:tbl></w:body></w:document>`);
  const w = await fillWord(await z.generateAsync({ type: "nodebuffer" }), [{ label: "Company name", value: "Example Events Limited" }]);
  const wx = await (await JSZip.loadAsync(w.buffer)).file("word/document.xml").async("string");
  const texts = [...wx.matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(m => (m[0].match(/<w:t(?:\s[^>]*)?>([^<]*)</) ?? [])[1] ?? "");
  ok(w.placed === 1 && texts[3] === "Example Events Limited" && texts[0] === "" && texts[1] === "", "Word: the answer goes in the cell beside its label, not the first empty cell in the row");

  const wb0 = new ExcelJS.Workbook();
  const cover = wb0.addWorksheet("Cover"); cover.getCell("B2").value = "Do not edit";
  const sq = wb0.addWorksheet("SQ"); sq.getCell("A3").value = "VAT number"; sq.getCell("C7").value = "Already answered";
  const xl = await fillExcel(Buffer.from(await wb0.xlsx.writeBuffer()), [
    { label: "Legal name", value: "Example Events Limited", anchor: "Missing!B2" },
    { label: "VAT number", value: "GB123", anchor: "SQ!C7" },
  ]);
  const wb1 = new ExcelJS.Workbook(); await wb1.xlsx.load(xl.buffer);
  ok(wb1.getWorksheet("Cover").getCell("B2").text === "Do not edit", "Excel: a cell on a sheet that isn't there doesn't land on the first sheet");
  ok(wb1.getWorksheet("SQ").getCell("C7").text === "Already answered", "Excel: a cell that already has something in it isn't written over");
  ok(wb1.getWorksheet("SQ").getCell("B3").text === "GB123", "Excel: then the answer goes beside its label instead");
  ok(xl.placed === 1 && xl.missed === 1, "Excel: what couldn't be placed is counted as missed");
});
