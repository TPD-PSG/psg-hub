import { run } from "./lib.mjs";

// Crew expenses, stage 2 (6 Dec 2026): Crewing or Finance check claims, grouped by job number, and
// add them for crew; admins set the rates. Made-up crew only; nothing is emailed.
export default () => run("crew-expenses-check", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { crewIds: [], jobIds: [], settings: null };
  try {
    made.settings = await db.setting.findMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } });
    const a = await login(admin.email), m = await login(member.email), c = await login(client.email), f = await login(free.email);
    const json = r => r.json();
    const L = "/api/crew-expenses";

    // ── Who can see them ───────────────────────────────────────────────────
    ok([401, 302, 307].includes((await anon(L)).status), "signed out: nothing");
    ok((await c(L)).status === 403 && (await f(L)).status === 403, "clients and freelancers can't see crew expenses");
    const memberCan = (await m(L)).status; // the test member has Productions only, but can open the Rentals & Crew space
    const rentalsSpace = await db.entity.findFirst({ where: { hasSpace: true, spaceKind: "rentals", archived: false } });
    ok(memberCan === (rentalsSpace ? 200 : 403), "staff without Finance see them only if they can open Rentals & Crew");
    ok((await a(L)).status === 200 && (await a(`${L}?show=bogus`)).status === 400, "admins see them; odd filters are refused");

    // ── Some claims ────────────────────────────────────────────────────────
    const prod = await db.production.findFirst({ select: { id: true } });
    const crew = await db.crew.create({ data: { name: "Checkme Testcrew", discipline: "Lighting" } });
    const crew2 = await db.crew.create({ data: { name: "Second Testcrew", discipline: "Sound" } });
    made.crewIds.push(crew.id, crew2.id);
    const job = await db.crewJob.create({ data: { productionId: prod.id, role: "Check test LX", date: new Date("2026-11-20T00:00:00Z"), places: 2, flexNumber: "26-9901" } });
    made.jobIds.push(job.id);
    const offer = await db.crewOffer.create({ data: { jobId: job.id, crewId: crew.id, token: "checkTestToken_" + Date.now().toString(36).padEnd(12, "z"), status: "booked" } });
    const e1 = await db.crewExpense.create({ data: { crewId: crew.id, offerId: offer.id, productionId: prod.id, kind: "train", description: "Home to Coventry RTN", amount: 124, receiptName: "t.jpg", receiptMime: "image/jpeg", receiptData: Buffer.from([0xff, 0xd8, 0xff]).toString("base64") } });
    const e2 = await db.crewExpense.create({ data: { crewId: crew.id, offerId: offer.id, productionId: prod.id, kind: "mileage", description: "Home to Birmingham Rep and back", miles: 179, returnTrip: true, mileRate: 0.55, amount: 196.9 } });
    const e3 = await db.crewExpense.create({ data: { crewId: crew2.id, kind: "other", description: "Parking", amount: 12.5, flexNumber: "26-9902" } });

    let d = await json(await a(`${L}?q=Testcrew`));
    const g1 = d.groups.find(g => g.project === "26-9901"), g2 = d.groups.find(g => g.project === "26-9902");
    ok(g1?.items.length === 2 && g1.waiting === 2 && g1.approved === 0 && g2?.items.length === 1, "waiting claims are grouped by job number (the crew job's Flex number, or the claim's own)");
    ok(g1.items.some(i => i.crew === "Checkme Testcrew" && i.job?.role === "Check test LX"), "…with who sent it and the booking it's for");
    const rc = await a(`${L}/${e1.id}/receipt`);
    ok(rc.status === 200 && rc.headers.get("content-type") === "image/jpeg" && (await c(`${L}/${e1.id}/receipt`)).status === 403, "checkers can open the receipt; clients can't");

    // ── Checking ───────────────────────────────────────────────────────────
    const patch = (who, id, body) => who(`${L}/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    ok((await patch(a, e1.id, { status: "queried" })).status === 400, "a query needs the question");
    let r = await patch(a, e1.id, { status: "queried", note: "Was this off-peak?" });
    let v = await json(r);
    ok(r.status === 200 && v.status === "queried" && v.checkNote === "Was this off-peak?" && v.checkedBy, "querying keeps the question (crew see it) and who asked");
    r = await patch(a, e1.id, { status: "approved" });
    v = await json(r);
    ok(v.status === "approved" && v.checkNote === null, "approving clears the question");
    ok((await patch(a, e2.id, { status: "rejected" })).status === 400 && (await patch(a, e2.id, { status: "rejected", note: "Already on the hire" })).status === 200, "rejecting needs a reason");
    ok((await patch(a, e2.id, { status: "submitted" })).status === 400 && (await patch(c, e2.id, { status: "approved" })).status === 403, "can't set it back to waiting; clients can't check");
    ok((await patch(a, e3.id, { flexNumber: "<x>" })).status === 400 && (await json(await patch(a, e3.id, { flexNumber: "26-9901" }))).project === "26-9901", "the job number can be corrected");
    ok((await a(`${L}/${e1.id}`, { method: "DELETE" })).status === 409, "crew's own claims are rejected, not removed");
    await patch(a, e3.id, { status: "approved" });
    d = await json(await a(`${L}?show=approved&q=Testcrew`));
    const g = d.groups.find(x => x.project === "26-9901");
    ok(g?.approved === 136.5 && g.recharge === 139.91 && g.items.length === 2, "the approved total and its 2.5% recharge (124 + 12.50 = 136.50 → 139.91)");
    ok((await json(await a(`${L}?show=rejected&q=Testcrew`))).groups.flatMap(x => x.items).some(i => i.id === e2.id), "rejected ones are kept, under Rejected");

    // ── Adding one for someone ─────────────────────────────────────────────
    const found = await json(await a(`${L}/crew?q=Checkme`));
    ok(found.length === 1 && found[0].id === crew.id && !("email" in found[0]), "find crew by name (names only)");
    const bk = await json(await a(`${L}/bookings?crewId=${crew.id}`));
    ok(bk.length === 1 && bk[0].id === offer.id && bk[0].project === "26-9901", "…and their Hub bookings, with the job number");
    const add = body => a(L, { method: "POST", body: JSON.stringify(body) });
    ok((await add({ crewId: crew2.id, kind: "mileage", fromPlace: "A", toPlace: "B", miles: 10 })).status === 400, "not booked through the Hub: it needs a job number");
    ok((await add({ crewId: crew2.id, offerId: offer.id, kind: "mileage", fromPlace: "A", toPlace: "B", miles: 10 })).status === 400, "…and someone else's booking is refused");
    ok((await add({ crewId: crew2.id, flexNumber: "26-9902", kind: "other", description: "Taxi", amount: 20 })).status === 400, "a cost still needs its receipt");
    r = await add({ crewId: crew2.id, flexNumber: "26-9902", kind: "mileage", fromPlace: "Home", toPlace: "Wembley", miles: 50, returnTrip: true, source: "invoice" });
    v = await json(r);
    ok(r.status === 201 && v.amount === 55 && v.status === "approved" && v.source === "invoice" && v.addedBy && v.project === "26-9902", "added from their invoice: worked out, and approved as it's added");
    r = await add({ crewId: crew.id, offerId: offer.id, kind: "other", description: "Parking", amount: 8, receipt: { name: "p.png", dataUrl: "data:image/png;base64," + Buffer.from("\x89PNG\r\n", "latin1").toString("base64") } });
    const v2 = await json(r);
    ok(r.status === 201 && v2.project === "26-9901" && v2.job?.role === "Check test LX", "added against their booking: it takes the booking's job number");
    ok((await a(`${L}/${v.id}`, { method: "DELETE" })).status === 200 && !(await db.crewExpense.findUnique({ where: { id: v.id } })), "one staff added can be removed");
    ok((await c(L, { method: "POST", body: "{}" })).status === 403, "clients can't add them");

    // ── Rates ──────────────────────────────────────────────────────────────
    const R = `${L}/rates`;
    const put = (who, body) => who(R, { method: "PUT", body: JSON.stringify(body) });
    if (memberCan === 200) ok((await put(m, { mileRate: 0.6, rechargePct: 3 })).status === 403, "only admins change the rates");
    ok((await put(a, { mileRate: 60, rechargePct: 3 })).status === 400 && (await put(a, { mileRate: 0.6, rechargePct: 300 })).status === 400, "odd rates are refused");
    r = await put(a, { mileRate: 0.6, rechargePct: 3 });
    d = await json(r);
    ok(r.status === 200 && d.mileRate === 0.6 && d.rechargePct === 3, "an admin can change them");
    const crewView = await json(await anon(`/api/crew-offer/${offer.token}/expenses`));
    ok(crewView.mileRate === 0.6, "…and crew's form uses the new mileage rate");
  } finally {
    await db.setting.deleteMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } });
    for (const s of made.settings ?? []) await db.setting.create({ data: { key: s.key, value: s.value } });
    if (made.jobIds.length) await db.crewJob.deleteMany({ where: { id: { in: made.jobIds } } });
    if (made.crewIds.length) await db.crew.deleteMany({ where: { id: { in: made.crewIds } } });
    ok((await db.crewExpense.count({ where: { crewId: { in: made.crewIds } } })) === 0, "test claims cleaned up");
  }
});
