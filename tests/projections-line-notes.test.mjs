import { run } from "./lib.mjs";

// Finance › Projections (16 Dec 2026, Toby: "can i make notes on lines in projections so i can note what the
// income is"): a free-text note on each line, kept when a version is copied, and put in the Excel download.
export default () => run("projections-line-notes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  let e = null;
  try {
    const a = await login(admin.email);
    e = await db.entity.create({ data: { name: "ZZ Line notes", slug: "zz-line-notes" } });
    const p = await db.projection.create({ data: { entityId: e.id, yearEnd: new Date("2033-03-31T00:00:00Z") } });
    const v = await db.projectionVersion.create({ data: { projectionId: p.id, number: 1, label: "V1", firstWeek: new Date("2032-03-29"), weeks: 52, createdById: admin.id, openingBalance: 0, weekNotes: "[]" } });
    const json = { "Content-Type": "application/json" };
    const base = `/api/finance/projections/versions/${v.id}`;
    const add = await a(`${base}/lines`, { method: "POST", headers: json, body: JSON.stringify({ section: "income", name: "ZZ PM fees", nominalCode: "4000", note: "  ZZ Three stages, last on opening night  " }) });
    const id = (await add.json()).id;
    let d = await (await a(base)).json();
    ok(add.status === 200 && d.lines?.find(l => l.id === id)?.note === "ZZ Three stages, last on opening night", "a new line keeps its note (spaces trimmed)");
    const pr = await a(`${base}/lines/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ note: "ZZ Changed note" }) });
    d = await (await a(base)).json();
    ok(pr.status === 200 && d.lines.find(l => l.id === id).note === "ZZ Changed note", "the note can be changed");
    const cp = await (await a(`${base}/copy`, { method: "POST", headers: json, body: JSON.stringify({ label: "ZZ V2" }) })).json();
    const d2 = await (await a(`/api/finance/projections/versions/${cp.versionId}`)).json();
    ok(d2.lines?.find(l => l.name === "ZZ PM fees")?.note === "ZZ Changed note", "a copied version keeps the note");
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(await (await a(`${base}/export`)).arrayBuffer()));
    let found = null;
    wb.getWorksheet("Cashflow").eachRow(r => { if (r.getCell(2).value === "ZZ PM fees") found = r.getCell(2).note; });
    ok(JSON.stringify(found ?? "").includes("ZZ Changed note"), "the Excel download has the note on the line's name");
    await a(`${base}/lines/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ note: "" }) });
    ok((await (await a(base)).json()).lines.find(l => l.id === id).note === null, "emptying the note removes it");
    const view = await login(users[0].email);
    ok((await view(`${base}/lines/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ note: "ZZ no" }) })).status >= 400, "someone who can't edit projections can't change a note");
  } finally {
    if (e) { await db.projection.deleteMany({ where: { entityId: e.id } }).catch(() => {}); await db.entity.delete({ where: { id: e.id } }).catch(() => {}); }
  }
});
