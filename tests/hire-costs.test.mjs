import { run } from "./lib.mjs";
import { costDescription, costFields, roomsToBook, nightsBetween, MILE_RATE } from "../lib/hireCosts.ts";

// Travel and stay on a hire (5 Dec 2026): hotels, travel, mileage, per diems and expenses for the crew.
// Each costs us (in the hire's margin, flagged to Finance to pay); a client price adds a charge line
// that follows it. The rooms the booked crew may need are worked out from their runs of days.
export default () => run("hire-costs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(costDescription({ kind: "hotel", what: "Premier Inn Salford", quantity: 2, who: "Ann Smith" }) === "Hotel: Premier Inn Salford, 2 nights · Ann Smith", "a hotel describes itself with its nights and who");
  ok(costDescription({ kind: "mileage", what: null, quantity: 120, who: null }) === "Mileage: 120 miles" && costDescription({ kind: "travel", what: "Train", quantity: 1, who: null }) === "Travel: Train", "mileage counts miles; a single ticket needs no count");
  ok(nightsBetween("2099-07-01", "2099-07-03") === 2, "two nights between the 1st and the 3rd");
  ok("error" in costFields({ kind: "hotel", date: "2099-07-01", unitCost: 80 }) && "error" in costFields({ kind: "hotel", date: "2099-07-03", endDate: "2099-07-03", unitCost: 80 }), "a hotel needs a check-out after its check-in");
  const h2 = costFields({ kind: "hotel", date: "2099-07-01", endDate: "2099-07-04", rooms: 2, unitCost: 80 });
  ok(h2.data?.quantity === 6, "a hotel's quantity is nights × rooms");
  const kept = costFields({ unitCost: 90 }, { kind: "hotel", date: "2099-07-01", endDate: "2099-07-04", quantity: 6 });
  ok(kept.data?.quantity === 6 && kept.data.unitCost === 90, "changing a hotel's rate keeps its rooms");
  ok(costFields({ kind: "mileage", quantity: 100 }).data?.unitCost === MILE_RATE && "error" in costFields({ kind: "travel", quantity: 1 }), "mileage is 55p a mile unless said; anything else needs its cost");
  ok("error" in costFields({ kind: "taxi", unitCost: 1 }) && "error" in costFields({ kind: "expense", unitCost: 1, status: "maybe" }), "unknown sorts and statuses are refused");
  const run3 = JSON.stringify([{ date: "2099-07-01", days: 1 }, { date: "2099-07-02", days: 1 }, { date: "2099-07-03", days: 1 }]);
  const need = roomsToBook([{ crewId: 1, name: "Ann", role: "Rigger", runDays: run3 }, { crewId: 2, name: "Bob", role: "Tech", runDays: null }], []);
  ok(need.length === 1 && need[0].checkIn === "2099-07-01" && need[0].checkOut === "2099-07-03" && need[0].nights.length === 2, "a 3-day run needs 2 nights; a single day needs none");
  ok(roomsToBook([{ crewId: 1, name: "Ann", role: "Rigger", runDays: run3 }], [{ crewId: 1, date: "2099-07-01", endDate: "2099-07-03" }]).length === 0, "a hotel for that person covers it");

  // ── On a hire ──────────────────────────────────────────────────────────────
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null, hotel = null;
  const crewIds = [];
  try {
    entity = await db.entity.create({ data: { name: "Hire costs co", slug: "rentals-hirecosts", hasSpace: true, spaceKind: "rentals" } });
    hotel = await db.hotel.create({ data: { name: "Zz Cost Hotel", city: "Salford" } });
    const S = "/api/spaces/rentals-hirecosts/rentals";
    let r = await send(m, `${S}/hires`, "POST", { title: "Tour opener", outDate: "2099-07-01", returnDate: "2099-07-05",
      charges: [{ crewRole: "Rigger", crewPeople: 1, crewDays: 3, unitPrice: 250, unitCost: 180 }, { description: "Delivery", quantity: 1, unitPrice: 100 }] });
    const hire = await json(r);
    const C = `/api/rentals/hires/${hire.id}/costs`;
    ok((await f(C)).status >= 403, "freelancers can't see a hire's travel and stay");
    ok((await send(f, C, "POST", { kind: "expense", unitCost: 10 })).status >= 403, "or add to it");

    // A hotel from the Hotels list, charged on to the client
    r = await send(m, C, "POST", { kind: "hotel", hotelId: hotel.id, date: "2099-07-01", endDate: "2099-07-03", rooms: 2, unitCost: 80, unitPrice: 95 });
    let st = await json(r);
    const ho = st.costs[0];
    ok(r.status === 201 || r.status === 200, "a hotel is added");
    ok(ho.description === "Hotel: Zz Cost Hotel, 4 nights" && ho.quantity === 4 && ho.supplierName === "Zz Cost Hotel" && ho.status === "needed" && ho.date === "2099-07-01", "it's named after the hotel, 2 nights × 2 rooms, the hotel is who's paid, and it's still to book");
    let ch = await db.rentalHireCharge.findFirst({ where: { costId: ho.id } });
    ok(ch && ch.quantity === 4 && ch.unitPrice === 95 && ch.unitCost === null && ch.description === ho.description, "the client is charged for it on a line with no cost of its own");
    r = await send(m, C, "POST", { kind: "mileage", what: "Van to venue", who: "Driver", quantity: 200 });
    st = await json(r);
    ok(st.costs.length === 2 && st.costs[1].unitCost === 0.55 && st.costs[1].description === "Mileage: Van to venue, 200 miles · Driver" && !(await db.rentalHireCharge.findFirst({ where: { costId: st.costs[1].id } })), "mileage at 55p a mile, for a named person, not charged on");
    ok(st.total === 4 * 80 + 110 && st.toBook === 2, "the panel totals what it costs us and counts what's still to book");

    // The hire's money: the recharge is revenue, the cost counted once
    let g = await json(await m(`/api/rentals/hires/${hire.id}`));
    ok(g.totals.charges === 3 * 250 + 100 + 4 * 95, "the hotel recharge is in the hire's charges");
    ok(g.totals.cost === 3 * 180 + 320 + 110, "and its cost (with the mileage) is in the hire's cost, once");

    // Changes: the charge follows; taking the price off removes it; a status-only change keeps the rest
    r = await send(m, `/api/rentals/costs/${ho.id}`, "PATCH", { endDate: "2099-07-04", reference: "PI-123" });
    st = await json(r);
    let ho2 = st.costs.find(c => c.id === ho.id);
    ch = await db.rentalHireCharge.findFirst({ where: { costId: ho.id } });
    ok(r.status === 200 && ho2.quantity === 6 && ho2.reference === "PI-123" && ch.quantity === 6, "a longer stay keeps 2 rooms (now 6 nights) and its charge follows");
    st = await json(await send(m, `/api/rentals/costs/${ho.id}`, "PATCH", { status: "booked" }));
    ho2 = st.costs.find(c => c.id === ho.id);
    ok(ho2.status === "booked" && ho2.quantity === 6 && ho2.unitPrice === 95, "marking it booked changes nothing else");
    await send(m, `/api/rentals/costs/${ho.id}`, "PATCH", { unitPrice: null });
    ok(!(await db.rentalHireCharge.findFirst({ where: { costId: ho.id } })), "no client price, no charge line");
    await send(m, `/api/rentals/costs/${ho.id}`, "PATCH", { unitPrice: 95 });
    // Saving the hire's form (which leaves linked lines out) keeps the hotel's line
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { charges: [{ crewRole: "Rigger", crewPeople: 1, crewDays: 3, unitPrice: 250, unitCost: 180 }, { description: "Delivery", quantity: 1, unitPrice: 100 }] });
    ok(!!(await db.rentalHireCharge.findFirst({ where: { costId: ho.id } })), "saving the hire keeps the hotel's charge line");

    // Rooms to book: the rigger's 3-day run, once booked
    g = await json(await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" }));
    const job = await db.crewJob.findFirst({ where: { hireId: hire.id } });
    const ann = await db.crew.create({ data: { name: "Ann Costs", discipline: "Rigger", email: "ann.costs@example.test" } });
    crewIds.push(ann.id);
    await send(m, `/api/crew-jobs/${job.id}/offers`, "POST", { crewIds: [ann.id] });
    const offer = await db.crewOffer.findFirst({ where: { jobId: job.id, crewId: ann.id } });
    await send(m, `/api/crew-offers/${offer.id}`, "PATCH", { action: "book", tell: false });
    st = await json(await m(C));
    ok(st.rooms.length === 1 && st.rooms[0].crewId === ann.id && st.rooms[0].nights.length === 2 && st.people.some(p => p.id === ann.id), "Ann's 3-day run shows 2 nights to book, and she can be picked");
    r = await send(m, C, "POST", { kind: "hotel", what: "Travelodge", crewId: ann.id, date: "2099-07-01", endDate: "2099-07-03", unitCost: 70 });
    st = await json(r);
    ok(st.rooms.length === 0 && st.costs.find(c => c.crewId === ann.id)?.description === "Hotel: Travelodge, 2 nights · Ann Costs", "booking her a room clears it");

    // Finance: ready to pay
    const F = `/api/rentals/hires/${hire.id}/flags`;
    r = await send(m, F, "POST", { kind: "cost", costId: ho.id });
    const fl = await json(r);
    ok(r.status === 201 && fl.kind === "cost" && fl.costId === ho.id && fl.netAmount === 480 && fl.party === "Zz Cost Hotel", "a cost is flagged to Finance to pay its supplier");
    const mile = st.costs.find(c => c.kind === "mileage");
    const fm = await json(await send(m, F, "POST", { kind: "cost", costId: mile.id }));
    ok(fm.party === "Driver" && fm.netAmount === 110, "mileage is paid to the person");
    await send(m, `/api/rentals/costs/${mile.id}`, "DELETE");
    ok(!(await db.financeFlag.findFirst({ where: { key: `cost:${mile.id}` } })), "removing a cost withdraws its open flag");

    // Reports: the margin counts travel and stay
    const rep = await json(await m(`${S}/reports?from=2099-07-01&to=2099-07-31`));
    const row = rep.hires.find(x => x.id === hire.id);
    ok(row && row.travel === 480 + 140 && row.charges === 3 * 180 && row.cost === 3 * 180 + 480 + 140, "the margin report shows travel and stay apart from charges" + (row ? "" : " (no row)") + (row && row.travel !== 620 ? ` (travel ${row.travel}, charges ${row.charges}, cost ${row.cost})` : ""));

    // Duplicate: the costs come too, to book again, with their client prices
    const dup = await json(await send(m, `/api/rentals/hires/${hire.id}/duplicate`, "POST", { outDate: "2099-08-01" }));
    const dc = await db.rentalHireCost.findMany({ where: { hireId: dup.id }, orderBy: { id: "asc" } });
    ok(dc.length === 2 && dc.every(c => c.status === "needed" && c.reference === null) && dc[0].date.toISOString().startsWith("2099-08-01"), "a copy has the travel and stay, to book, on its new dates");
    ok((await db.rentalHireCharge.count({ where: { hireId: dup.id, costId: { not: null } } })) === 1 && (await db.rentalHireCharge.count({ where: { hireId: dup.id, costId: null, description: { startsWith: "Hotel" } } })) === 0, "its hotel recharge comes as a linked line, not a loose copy");
  } finally {
    await db.notification.deleteMany({ where: { kind: "finance_flag", OR: [{ title: { contains: "Zz Cost Hotel" } }, { title: { contains: "Driver" } }, { title: { contains: "Ann Costs" } }] } });
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
    if (hotel) await db.hotel.delete({ where: { id: hotel.id } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
