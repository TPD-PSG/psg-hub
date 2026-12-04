import { run } from "./lib.mjs";
import { rowChange, sameRun } from "../lib/crewRun.ts";

// Crew booking, part 4 (5 Dec 2026): a coster changed after people were moved across. Once it's signed
// off again, the changes are sent (new days, or releases). And pay, charge and margin, for PSG staff only.
export default () => run("crew-changes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const a = [{ label: "In", date: "2099-03-02", days: 1 }], b = [{ label: "In", date: "2099-03-02", days: 0.5 }];
  ok(sameRun(a, JSON.parse(JSON.stringify(a))) && !sameRun(a, b), "a run is the same only with the same days");
  ok(rowChange(null, { runDays: JSON.stringify(a), people: [1] }) === "removed", "off the coster: removed");
  ok(rowChange({ crewId: 2, run: a }, { runDays: JSON.stringify(a), people: [1] }) === "person", "someone else named: person");
  ok(rowChange({ crewId: 1, run: b }, { runDays: JSON.stringify(a), people: [1] }) === "days" && rowChange({ crewId: null, run: b }, { runDays: JSON.stringify(a), people: [5, 6] }) === "days", "new days");
  ok(rowChange({ crewId: 1, run: a }, { runDays: JSON.stringify(a), people: [1] }) === null && rowChange({ crewId: null, run: a }, { runDays: JSON.stringify(a), people: [5] }) === null, "no change");

  // ── On the Hub ─────────────────────────────────────────────────────────────
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let prod = null;
  const crewIds = [];
  const RATE_KEY = "zz changes rigger";
  try {
    prod = await db.production.create({ data: { name: "Crew changes test show", type: "play", status: "planning" } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    const mk = (name, discipline) => db.crew.create({ data: { name, discipline, email: `${name.split(" ")[0].toLowerCase()}.changes@example.test` } });
    const [ann, bea, cal, dan, eve] = await Promise.all([mk("Ann Changes", "Carpenter"), mk("Bea Changes", "Carpenter"), mk("Cal Changes", "Electrician"), mk("Dan Changes", "Electrician"), mk("Eve Changes", "Electrician")]);
    crewIds.push(ann.id, bea.id, cal.id, dan.id, eve.id);
    await db.crewPayRate.create({ data: { position: "ZZ Changes Rigger", key: RATE_KEY, dayRate: 150 } });
    const days = [{ id: "d1", label: "In", date: "2099-03-02" }, { id: "d2", label: "Tech", date: "2099-03-03" }, { id: "d3", label: "Show", date: "2099-03-04" }];
    const row = (id, position, crewId, rate, ds) => ({ id, deptId: "c", position, crewId, name: null, rate, days: ds });
    const content = { days, notes: null, departments: [{ id: "c", name: "Crew", code: null }], rows: [
      row("A", "Carpenter", ann.id, 355, { d1: 1, d2: 1 }),
      row("B", "Carpenter", bea.id, 300, { d1: 1 }),
      row("C", "Electrician", null, 375, { d2: 1 }),
      row("D", "Electrician", dan.id, 300, { d1: 1 }),
      row("E", "ZZ Changes Rigger", null, 250, { d1: 1, d2: 0.5 }),
    ] };
    const coster = await db.staffingCoster.create({ data: { productionId: prod.id, name: "Get-in", status: "signed_off", content: JSON.stringify(content) } });
    const U = `/api/costers/${coster.id}/crewing`;
    let r = await send(m, U, "POST", { moves: [
      { rowId: "A", via: "psg", payRate: 250 }, { rowId: "B", via: "direct" }, { rowId: "C", via: "psg", payRate: 280, crewIds: [cal.id] }, { rowId: "D", via: "psg", payRate: 200 },
    ] });
    ok(r.status === 201, "four rows moved across");
    const offerAnn = await db.crewOffer.findFirst({ where: { crewId: ann.id } });
    await send(m, `/api/crew-offers/${offerAnn.id}`, "PATCH", { action: "book", tell: false });

    // Pay, charge and margin
    ok((await f(U)).status === 403, "freelancers can't see pay or margin");
    let g = await json(await m(U));
    const R = id => g.rows.find(x => x.rowId === id);
    ok(R("A").charge === 710 && R("A").pay === 500 && R("A").margin === 210 && R("A").payFrom === "booked", "a booked row: charge 710, pay 500, margin 210");
    ok(R("B").pay === null && R("B").margin === null && R("B").payFrom === "none", "direct with the producer: no PSG pay, no margin");
    ok(R("E").payFrom === "standard" && R("E").pay === 225 && R("E").margin === 150, "not moved yet: the standard pay as a guide (half day paid half)");
    ok(g.totals.charge === 710 + 300 + 375 + 300 + 375 && g.totals.pay === 500 + 280 + 200 + 225 && g.totals.margin === 210 + 95 + 100 + 150 && g.totals.noPay === 1 && g.changes === 0, "totals, with rows PSG doesn't pay left out of the margin");

    // The coster changes: A gets another day, B comes off, C gets a named person, D stays
    const changed = { ...content, rows: [row("A", "Carpenter", ann.id, 355, { d1: 1, d2: 1, d3: 1 }), row("B", "Carpenter", bea.id, 300, {}), row("C", "Electrician", eve.id, 375, { d2: 1 }), content.rows[3], content.rows[4]] };
    r = await send(m, `/api/costers/${coster.id}`, "PUT", { content: changed });
    ok(r.status === 200 && (await json(r)).status === "draft", "saving a change makes it a draft again");
    g = await json(await m(U));
    ok(g.changes === 3, "three changes waiting");
    ok((await send(m, `${U}/changes`, "POST", { rowIds: ["A"] })).status === 409, "not sent until it's signed off again");
    await db.staffingCoster.update({ where: { id: coster.id }, data: { status: "signed_off" } });
    ok(R("A") && g.rows.find(x => x.rowId === "A").change === "days" && g.rows.find(x => x.rowId === "C").change === "person" && g.gone.some(x => x.rowId === "B" && x.change === "removed") && !g.rows.find(x => x.rowId === "D").change, "new days, someone else, and taken off");
    ok((await send(m, `${U}/changes`, "POST", { rowIds: ["D"] })).status === 409, "a row that hasn't changed can't be sent");

    r = await send(m, `${U}/changes`, "POST", { rowIds: ["A", "B", "C"] });
    g = await json(r);
    ok(r.status === 200 && g.done.length === 3 && g.told === 2 && g.changes === 0, "sent: Ann told her new days, Cal told he's no longer needed");
    const jobA = await db.crewJob.findFirst({ where: { costerId: coster.id, costerRowId: "A" }, include: { offers: true } });
    const pcAnn = await db.productionCrew.findFirst({ where: { productionId: prod.id, crewId: ann.id } });
    ok(JSON.parse(jobA.runDays).length === 3 && jobA.offers[0].status === "booked" && JSON.parse(pcAnn.runDays).length === 3 && pcAnn.endDate.toISOString().startsWith("2099-03-04"), "Ann stays booked, on the new days");
    ok((await db.productionCrew.count({ where: { productionId: prod.id, crewId: bea.id } })) === 0 && !g.gone.length, "Bea comes off the crew list");
    ok((await db.crewJob.count({ where: { costerId: coster.id, costerRowId: "C" } })) === 0 && (await db.crewOffer.count({ where: { crewId: cal.id } })) === 0 && g.rows.find(x => x.rowId === "C").moved === null, "Cal's job goes, and the row can be moved across again (to Eve)");
    ok((await send(m, U, "POST", { moves: [{ rowId: "C", via: "psg", payRate: 280 }] })).status === 201 && (await db.crewOffer.count({ where: { crewId: eve.id } })) === 1, "moved across again, to Eve");
  } finally {
    if (prod) await db.production.delete({ where: { id: prod.id } }).catch(() => {});
    await db.crewPayRate.deleteMany({ where: { key: RATE_KEY } });
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
