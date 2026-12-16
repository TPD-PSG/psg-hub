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
    // reordering (16 Dec 2026): ↑ / ↓ move a line within its section
    const add2 = async n => (await (await a(`${base}/lines`, { method: "POST", headers: json, body: JSON.stringify({ section: "income", name: n, nominalCode: "4000" }) })).json()).id;
    const b2 = await add2("ZZ Second"), b3 = await add2("ZZ Third");
    const order = async () => (await (await a(base)).json()).lines.filter(l => l.section === "income").map(l => l.name).join(",");
    const mv = (lid, move) => a(`${base}/lines/${lid}`, { method: "PATCH", headers: json, body: JSON.stringify({ move }) });
    ok((await mv(b3, "up")).status === 200 && (await order()) === "ZZ PM fees,ZZ Third,ZZ Second", `moving a line up swaps it with the one above (${await order()})`);
    await mv(id, "down");
    ok((await order()) === "ZZ Third,ZZ PM fees,ZZ Second", `moving a line down swaps it with the one below (${await order()})`);
    await mv(b2, "down");
    ok((await order()) === "ZZ Third,ZZ PM fees,ZZ Second", "the bottom line can't go further down");
    ok((await mv(b2, "sideways")).status === 400, "only up or down");
    // week notes (16 Dec 2026)
    const wk = body => a(base, { method: "PATCH", headers: json, body: JSON.stringify(body) });
    ok((await wk({ weekNote: { week: 99, text: "ZZ" } })).status === 400, "a week note must be on a week of the version");
    await db.projectionVersion.update({ where: { id: v.id }, data: { weekNotes: JSON.stringify([{ label: "Shows", week: 3, text: "ZZ from the workbook" }]) } });
    ok((await wk({ weekNote: { week: 3, text: " ZZ Jack get-in " } })).status === 200, "a note can be put on a week");
    let notes = (await (await a(base)).json()).notes;
    ok(notes.length === 2 && notes.some(n => n.label === "Note" && n.week === 3 && n.text === "ZZ Jack get-in") && notes.some(n => n.label === "Shows"), "it sits next to the imported note, which stays");
    await wk({ weekNote: { week: 3, text: "ZZ Jack opens" } });
    notes = (await (await a(base)).json()).notes;
    ok(notes.filter(n => n.label === "Note").length === 1 && notes.find(n => n.label === "Note").text === "ZZ Jack opens", "changing it replaces it");
    const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(Buffer.from(await (await a(`${base}/export`)).arrayBuffer()));
    ok(JSON.stringify(wb2.getWorksheet("Cashflow").getRow(3).getCell(4 + 3).note ?? "").includes("ZZ Jack opens"), "the Excel download has the week note on that week's date");
    await wk({ weekNote: { week: 3, text: "" } });
    notes = (await (await a(base)).json()).notes;
    ok(notes.length === 1 && notes[0].label === "Shows", "emptying it removes only the typed note");
    // cell notes (16 Dec 2026)
    const cn = body => a(`${base}/lines/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ cellNote: body }) });
    ok((await cn({ week: 999, text: "ZZ" })).status === 400, "a cell note must be on a week of the version");
    ok((await cn({ week: 5, text: " ZZ Jack 2nd instalment " })).status === 200 && (await cn({ week: 6, text: "ZZ Panto deposit" })).status === 200, "notes can go on single cells");
    let ln = (await (await a(base)).json()).lines.find(l => l.id === id);
    ok(ln.cellNotes?.["5"] === "ZZ Jack 2nd instalment" && ln.cellNotes?.["6"] === "ZZ Panto deposit", "each cell keeps its own note");
    const wb3 = new ExcelJS.Workbook(); await wb3.xlsx.load(Buffer.from(await (await a(`${base}/export`)).arrayBuffer()));
    const cashWs = wb3.getWorksheet("Cashflow"); let cellFound = false;
    cashWs.eachRow(r => r.eachCell(c => { if (JSON.stringify(c.note ?? "").includes("ZZ Panto deposit")) cellFound = true; }));
    ok(cellFound, "the Excel download has the cell note on that cell");
    const cp3 = await (await a(`${base}/copy`, { method: "POST", headers: json, body: JSON.stringify({ label: "ZZ V4" }) })).json();
    ok(Object.values((await (await a(`/api/finance/projections/versions/${cp3.versionId}`)).json()).lines.find(l => l.name === ln.name)?.cellNotes ?? {}).includes("ZZ Panto deposit"), "a copied version keeps the cell notes");
    await cn({ week: 6, text: "" });
    ln = (await (await a(base)).json()).lines.find(l => l.id === id);
    ok(!ln.cellNotes["6"] && ln.cellNotes["5"], "emptying a cell note removes just that one");
    // P&L notes (16 Dec 2026)
    ok((await wk({ plNote: { text: "ZZ" } })).status === 400, "a P&L note needs a row or a month");
    ok((await wk({ plNote: { row: "4000", text: "ZZ PM fees from two shows" } })).status === 200 && (await wk({ plNote: { month: 8, text: "ZZ Panto opens" } })).status === 200, "a note can go on a P&L row and on a month");
    let pl = (await (await a(base)).json()).plNotes;
    ok(pl?.rows?.["4000"] === "ZZ PM fees from two shows" && pl?.months?.["8"] === "ZZ Panto opens", "both come back");
    const cp2 = await (await a(`${base}/copy`, { method: "POST", headers: json, body: JSON.stringify({ label: "ZZ V3" }) })).json();
    ok((await (await a(`/api/finance/projections/versions/${cp2.versionId}`)).json()).plNotes?.months?.["8"] === "ZZ Panto opens", "a copied version keeps the P&L notes");
    await wk({ plNote: { month: 8, text: "" } });
    pl = (await (await a(base)).json()).plNotes;
    ok(!pl.months["8"] && pl.rows["4000"], "emptying a month note removes just that one");
    const view = await login(users[0].email);
    ok((await view(base, { method: "PATCH", headers: json, body: JSON.stringify({ weekNote: { week: 1, text: "ZZ no" } }) })).status >= 400, "someone who can't edit projections can't add a week note");
    ok((await view(`${base}/lines/${b2}`, { method: "PATCH", headers: json, body: JSON.stringify({ move: "up" }) })).status >= 400, "someone who can't edit projections can't reorder");
    ok((await view(`${base}/lines/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ cellNote: { week: 1, text: "ZZ no" } }) })).status >= 400, "someone who can't edit projections can't add a cell note");
    ok((await view(`${base}/lines/${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ note: "ZZ no" }) })).status >= 400, "someone who can't edit projections can't change a note");
  } finally {
    if (e) { await db.projection.deleteMany({ where: { entityId: e.id } }).catch(() => {}); await db.entity.delete({ where: { id: e.id } }).catch(() => {}); }
  }
});
