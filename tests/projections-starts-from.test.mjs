import { run } from "./lib.mjs";

// Finance › Projections (16 Dec 2026): a projection can start part-way through its year (the 2026/27 ones
// start on 1 December). Weeks before count nothing; the cash at the start is the balance going in.
export default () => run("projections-starts-from", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const YE = "2032-03-31";
  let e = null;
  try {
    const { cashGrid } = await import("../lib/projectionsCash.ts");
    const s = { firstWeek: "2031-03-31", weeks: 10, openingBalance: 1000, openingVat: 0, vatWorked: false, vatStagger: 3, startWeek: 4 };
    const line = { id: 1, section: "income", dir: "in", nominalCode: "4000", vat: false, rule: "typed", ruleData: null, amounts: Array(10).fill(100) };
    const cost = { id: 2, section: "overhead", dir: "out", nominalCode: "7000", vat: false, rule: "typed", ruleData: null, amounts: Array(10).fill(-0).map((_, i) => (i === 1 ? 5000 : 0)) };
    const g = cashGrid(s, [line, cost]);
    ok(g.lines[0].amounts.slice(0, 4).every(x => x === 0) && g.lines[0].amounts[4] === 100 && g.lines[0].total === 600, "weeks before the start count nothing");
    ok(g.closing[3] === 1000 && g.opening[4] === 1000 && g.yearEnd === 1600, "the cash at the start is the balance going into the first week");
    ok(g.lowest.week >= 4 && g.lowest.amount === 1100, "the lowest point is only looked for from the start");

    const a = await login(admin.email);
    e = await db.entity.create({ data: { name: "ZZ Starts from", slug: "zz-starts-from" } });
    const p = await db.projection.create({ data: { entityId: e.id, yearEnd: new Date(`${YE}T00:00:00Z`) } });
    const v = await db.projectionVersion.create({ data: { projectionId: p.id, number: 1, label: "V1", firstWeek: new Date("2031-03-31"), weeks: 52, createdById: admin.id, openingBalance: 5000, weekNotes: "[]" } });
    await db.projectionLine.create({ data: { versionId: v.id, section: "income", dir: "in", name: "ZZ Sales", nominalCode: "4000", amounts: JSON.stringify(Array(52).fill(1000)), sortOrder: 0 } });
    const patch = body => a(`/api/finance/projections/versions/${v.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    ok((await patch({ startsFrom: "2030-12-01" })).status === 400, "a start day outside the year is refused");
    const sr = await patch({ startsFrom: "2031-12-01" }); const st = await sr.text();
    ok(sr.status === 200, `a start day inside the year is saved (${sr.status} ${st.slice(0, 200)})`);
    let d = await (await a(`/api/finance/projections/versions/${v.id}`)).json();
    const sales = d.lines?.find(l => l.name === "ZZ Sales");
    // 1 Dec 2031 is a Monday, so the first week counted is w/c 1 Dec
    ok(d.settings?.startsFrom === "2031-12-01" && d.weeks?.[d.settings.startWeek] === "2031-12-01", `it starts in the week holding 1 December (${d.settings?.startsFrom}, ${d.weeks?.[d.settings?.startWeek]})`);
    ok(sales && sales.total === (52 - d.settings.startWeek) * 1000, "the line's total is only the weeks from the start");
    const xr = await a(`/api/finance/projections/versions/${v.id}/export`);
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(await xr.arrayBuffer()));
    const head = wb.getWorksheet("Cashflow").getRow(3).values.slice(1), plHead = wb.getWorksheet("P&L").getRow(3).values.slice(1);
    ok((typeof head[3] === "number" ? new Date(Date.UTC(1899, 11, 30) + head[3] * 864e5) : new Date(head[3])).toISOString().slice(0, 10) === "2031-12-01" && head.length === 3 + 52 - d.settings.startWeek, `the Excel cash sheet starts at w/c 1 Dec (${head[3]}, ${head.length} columns)`);
    ok(plHead[2] === "Dec" && plHead.length === 2 + 4 + 1, `the Excel P&L shows Dec to Mar (${plHead.slice(2).join(" ")})`);
    const pr = await a(`/api/finance/projections/versions/${v.id}/pdf`);
    ok(pr.status === 200 && (pr.headers.get("content-type") ?? "").includes("pdf"), "the PDF still downloads");
    ok((await patch({ startsFrom: null })).status === 200 && (await (await a(`/api/finance/projections/versions/${v.id}`)).json()).settings?.startsFrom === null, "Start with the year puts it back");
  } finally {
    if (e) { await db.projection.deleteMany({ where: { entityId: e.id } }).catch(() => {}); await db.entity.delete({ where: { id: e.id } }).catch(() => {}); }
  }
});
