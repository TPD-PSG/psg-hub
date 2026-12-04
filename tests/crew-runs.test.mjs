import { run, BASE } from "./lib.mjs";
import { rowRun, parseRun, runTotal, runSpan, runLabel, runLines, runPay, runPayLabel, daysText, bookableRows, cleanMove } from "../lib/crewRun.ts";

// Crew booking, part 2 (5 Dec 2026): from a signed-off staffing coster into crewing. Via PSG rows
// become one crew job for the whole run of days; via a company or direct go straight on the crew list.
export default () => run("crew-runs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const days = [{ id: "dp", label: "Paperwork", date: null }, { id: "d1", label: "Travel / In", date: "2099-03-02" }, { id: "d2", label: "In", date: "2099-03-03" }, { id: "d3", label: "Tech", date: "2099-03-04" }];
  const run1 = rowRun({ days }, { days: { d2: 1, dp: 1, d1: 0.5 } });
  ok(run1.length === 3 && run1[0].label === "Paperwork" && run1[1].days === 0.5 && runTotal(run1) === 2.5, "a row's run is its days, in the coster's order, with half days");
  ok(JSON.stringify(runSpan(run1)) === JSON.stringify({ first: "2099-03-02", last: "2099-03-03" }) && runSpan([{ label: "Paperwork", date: null, days: 1 }]) === null, "it spans its first to last dated day");
  ok(runLabel(run1) === "Mon 2 Mar to Tue 3 Mar (2½ days)" && daysText(0.5) === "½" && runLabel([{ label: "x", date: null, days: 1 }]) === "1 day", "a run reads as dates and days");
  ok(runLines(run1)[0] === "Date to be confirmed · Paperwork" && runLines(run1)[1] === "Mon 2 Mar · Travel / In · ½ day", "each day, for the crew");
  ok(runPay(250, run1) === 625 && runPayLabel(250, run1) === "£250 a day × 2½ days = £625" && runPay(null, run1) === null, "pay is the day rate × the days: a half day is half");
  ok(parseRun("not json") === null && parseRun(JSON.stringify([{ label: "In", date: "bad", days: 1 }, { label: "Out", date: "2099-03-05", days: 0 }]))?.length === 1, "a saved run is read back safely");
  const content = {
    days, notes: null,
    departments: [{ id: "carp", name: "Carpenters", code: null }],
    rows: [
      { id: "named", deptId: "carp", position: "ZZ Production Carpenter", crewId: 1, name: null, rate: 355, days: { d1: 1, d2: 1 } },
      { id: "contingency", deptId: "carp", position: "Contingency", crewId: null, name: null, rate: 300, days: { d1: 1 } },
      { id: "nodays", deptId: "carp", position: "Stage Crew", crewId: null, name: null, rate: 200, days: {} },
    ],
  };
  ok(bookableRows(content).map(x => x.row.id).join() === "named", "Contingency and rows with no days are never booked");
  const typed = { id: "t", deptId: "carp", position: "Rigger", crewId: null, name: "Tess Typed", rate: 300, days: { d1: 1 } };
  const nobody = { ...typed, name: null };
  ok("error" in cleanMove({ via: "psg", payRate: 300 }, typed) && "error" in cleanMove({ via: "psg", payRate: 300, newCrew: { email: "nope" } }, typed) && !("error" in cleanMove({ via: "psg", payRate: 300, newCrew: { phone: "07700 900123" } }, typed)), "a typed name needs an email or phone to go on the crew list");
  ok("error" in cleanMove({ via: "psg", payRate: 300 }, nobody) && cleanMove({ via: "psg", payRate: 300, crewIds: [3, 3, 4] }, nobody).data.crewIds.join() === "3,4", "no one named: pick who to ask");
  ok("error" in cleanMove({ via: "psg" }, content.rows[0]) && "error" in cleanMove({ via: "company" }, content.rows[0]) && "error" in cleanMove({ via: "direct" }, nobody) && "error" in cleanMove({ via: "maybe" }, content.rows[0]), "PSG needs a day rate, a company its name, and direct a person");
  ok(cleanMove({ via: "company", viaCompany: "Stage Crew Ltd", payRate: 999 }, content.rows[0]).data.payRate === null, "no PSG pay for a company booking");

  // ── On the Hub ─────────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let prod = null;
  const crewIds = [];
  try {
    prod = await db.production.create({ data: { name: "Crew runs test show", type: "play", status: "planning" } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    const ann = await db.crew.create({ data: { name: "Ann Runs", discipline: "Carpenter", email: "ann.runs@example.test" } });
    const bea = await db.crew.create({ data: { name: "Bea Runs", discipline: "Electrician", email: "bea.runs@example.test" } });
    const cal = await db.crew.create({ data: { name: "Cal Runs", discipline: "Electrician" } });
    crewIds.push(ann.id, bea.id, cal.id);
    const c = {
      days, notes: null,
      departments: [{ id: "carp", name: "Carpenters", code: null }, { id: "lx", name: "Lighting", code: null }],
      rows: [
        { id: "ann", deptId: "carp", position: "Production Carpenter", crewId: ann.id, name: null, rate: 355, days: { dp: 1, d1: 1, d2: 0.5 } },
        { id: "tess", deptId: "carp", position: "Carpenter", crewId: null, name: "Tess Runs", rate: 300, days: { d1: 1, d2: 1 } },
        { id: "open", deptId: "lx", position: "Production Electrician", crewId: null, name: null, rate: 375, days: { d2: 1, d3: 1 } },
        { id: "co", deptId: "lx", position: "Followspot", crewId: bea.id, name: null, rate: 250, days: { d3: 1 } },
        { id: "cont", deptId: "lx", position: "Contingency", crewId: null, name: null, rate: 300, days: { d3: 2 } },
      ],
    };
    const coster = await db.staffingCoster.create({ data: { productionId: prod.id, name: "Get-in", status: "draft", content: JSON.stringify(c) } });
    const U = `/api/costers/${coster.id}/crewing`;

    ok((await f(U)).status === 403, "freelancers can't see it");
    let g = await json(await m(U));
    ok(g.rows.length === 4 && !g.rows.some(r => r.rowId === "cont") && g.rows.find(r => r.rowId === "ann").days === 2.5 && g.rows.find(r => r.rowId === "ann").name === "Ann Runs", "each bookable row with its run (no Contingency)");
    const psgAnn = { rowId: "ann", via: "psg", payRate: 250, callTime: "08:00", location: "The Venue", notes: "Bring boots" };
    let r = await send(m, U, "POST", { moves: [psgAnn] });
    ok(r.status === 409, "not until it's signed off");
    await db.staffingCoster.update({ where: { id: coster.id }, data: { status: "signed_off" } });
    ok((await send(m, U, "POST", { moves: [{ rowId: "cont", via: "psg", payRate: 1 }] })).status === 400, "Contingency can't be moved");
    ok((await send(m, U, "POST", { moves: [psgAnn, { rowId: "tess", via: "psg", payRate: 250 }] })).status === 400 && (await db.crewJob.count({ where: { costerId: coster.id } })) === 0, "one bad row stops the lot: nothing's half done");
    ok((await send(m, U, "POST", { moves: [psgAnn, psgAnn] })).status === 400, "a row once");

    r = await send(m, U, "POST", { moves: [
      psgAnn,
      { rowId: "tess", via: "direct", newCrew: { email: "Tess.Runs@example.test" } },
      { rowId: "open", via: "psg", payRate: "300", crewIds: [bea.id, cal.id] },
      { rowId: "co", via: "company", viaCompany: "Spot Crew Ltd" },
    ] });
    g = await json(r);
    ok(r.status === 201 && g.done.length === 4, "four rows moved across");
    const jobAnn = await db.crewJob.findFirst({ where: { costerId: coster.id, costerRowId: "ann" }, include: { offers: true } });
    ok(jobAnn && jobAnn.places === 1 && jobAnn.payRate === 250 && jobAnn.payUnit === "day" && jobAnn.date.toISOString().startsWith("2099-03-02") && JSON.parse(jobAnn.runDays).length === 3 && jobAnn.offers.length === 1 && jobAnn.offers[0].crewId === ann.id, "via PSG: one crew job for the whole run, offered to the named person");
    const jobOpen = await db.crewJob.findFirst({ where: { costerId: coster.id, costerRowId: "open" }, include: { offers: true } });
    ok(jobOpen.offers.length === 2 && g.done.find(d => d.rowId === "open").links.some(l => l.name === "Cal Runs" && !l.emailed), "no one named: the shortlist is asked; links come back for those not emailed");
    const tess = await db.crew.findFirst({ where: { email: "tess.runs@example.test" } });
    if (tess) crewIds.push(tess.id);
    const pcTess = tess && await db.productionCrew.findFirst({ where: { productionId: prod.id, crewId: tess.id } });
    ok(tess && tess.discipline === "Carpenter" && pcTess?.bookedVia === "direct" && pcTess.dayRate === null && pcTess.startDate.toISOString().startsWith("2099-03-02") && pcTess.endDate.toISOString().startsWith("2099-03-03") && pcTess.costerRowId === "tess", "a typed name goes on the crew list, then on the show direct: no offer, no PSG pay");
    const pcBea = await db.productionCrew.findFirst({ where: { productionId: prod.id, crewId: bea.id, costerRowId: "co" } });
    ok(pcBea?.bookedVia === "company" && pcBea.viaCompany === "Spot Crew Ltd" && (await db.crewOffer.count({ where: { crewId: bea.id, job: { costerRowId: "co" } } })) === 0, "via a company: on the crew list, tagged");
    ok(g.rows.every(x => x.moved) && (await send(m, U, "POST", { moves: [psgAnn] })).status === 409, "each row moves across once");

    // The crew job list and the crew member's page show the run
    const list = await json(await m(`/api/crew-jobs?productionId=${prod.id}`));
    const lj = list.jobs.find(j => j.id === jobAnn.id);
    ok(lj.summary.run.length === 3, "the crew job carries its run of days");
    const pub = await json(await fetch(`${BASE}/api/crew-offer/${jobAnn.offers[0].token}`));
    ok(/^Monday,? 2 March 2099 to Tuesday,? 3 March 2099 \(2½ days\)$/.test(pub.job.date) && pub.job.days.length === 3 && pub.job.pay === "£250 a day × 2½ days = £625" && pub.canAnswer && !JSON.stringify(pub).includes("355"), "their page: each day, days × day rate, never the charge");

    // Booked: on the production's crew for the run, at their pay
    r = await send(m, `/api/crew-offers/${jobAnn.offers[0].id}`, "PATCH", { action: "book", tell: false });
    const booked = await json(r);
    const pcAnn = await db.productionCrew.findFirst({ where: { productionId: prod.id, crewId: ann.id } });
    ok(r.status === 200 && booked.summary.payTotal === 625 && pcAnn?.bookedVia === "psg" && pcAnn.dayRate === 250 && pcAnn.startDate.toISOString().startsWith("2099-03-02") && pcAnn.endDate.toISOString().startsWith("2099-03-03") && pcAnn.costerRowId === "ann" && JSON.parse(pcAnn.runDays).length === 3, "booked: on the crew list for the run, costing PSG £625");
    g = await json(await m(U));
    ok(g.rows.find(x => x.rowId === "ann").moved.booked[0] === "Ann Runs", "the coster shows who's booked");
    ok((await send(m, `/api/crew-jobs/${jobAnn.id}`, "PATCH", { date: "2099-06-01", payUnit: "hour" })).status === 400 && (await send(m, `/api/crew-jobs/${jobAnn.id}`, "PATCH", { date: "2099-06-01", payRate: 260 })).status === 200 && (await db.crewJob.findUnique({ where: { id: jobAnn.id } })).date.toISOString().startsWith("2099-03-02"), "a run's days come from the coster: its date can't be changed, and it's paid by the day");

    // Taking a job away frees its row to move again
    await send(m, `/api/crew-jobs/${jobOpen.id}`, "DELETE");
    g = await json(await m(U));
    ok(!g.rows.find(x => x.rowId === "open").moved, "remove its crew job and the row can be moved again");
  } finally {
    if (prod) await db.production.delete({ where: { id: prod.id } }).catch(() => {});
    await db.notification.deleteMany({ where: { kind: { in: ["crew_offer", "crew_offer_answered"] }, userId: { in: users.map(u => u.id) } } });
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
