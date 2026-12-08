import { run } from "./lib.mjs";
import { cleanStay, cleanHotel, nights, stayCost, accommodationTotals, stayLine } from "../lib/crewStayCore.ts";

// Crew booking accommodation, like TeamTrack (8 Dec 2026): hotels on a booking from the shared Hotels
// directory, people staying with check-in, check-out, booking ref and an optional rate a night; each
// person sees their own stay (never the rate). Own test data, removed at the end.
export default () => run("crew-accommodation", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(nights("2026-11-14", "2026-11-15") === 1 && nights("2026-11-08", "2026-11-11") === 3, "nights between check-in and check-out");
  const good = cleanStay({ pickId: 5, checkIn: "2026-11-08", checkOut: "2026-11-11", bookingRef: " BIU7131389 ", ratePerNight: "89.999" }, [5]);
  ok(good.pickId === 5 && good.bookingRef === "BIU7131389" && good.ratePerNight === 90, "a stay: trimmed ref, rate to the penny");
  ok("error" in cleanStay({ pickId: 6, checkIn: "2026-11-08", checkOut: "2026-11-11" }, [5]), "only someone on this booking");
  ok("error" in cleanStay({ pickId: 5, checkIn: "2026-11-11", checkOut: "2026-11-11" }, [5]) && "error" in cleanStay({ pickId: 5, checkIn: "11-11-2026", checkOut: "2026-11-12" }, [5]), "check-out after check-in; dates as dates");
  ok("error" in cleanStay({ pickId: 5, checkIn: "2026-11-08", checkOut: "2026-11-09", ratePerNight: -1 }, [5]) && cleanStay({ pickId: 5, checkIn: "2026-11-08", checkOut: "2026-11-09", ratePerNight: "" }, [5]).ratePerNight === null, "the rate is optional, never negative");
  ok("error" in cleanHotel({ name: " " }) && cleanHotel({ name: "Premier Inn", postcode: "sw19 1ne" }).postcode === "SW19 1NE", "a hotel needs a name; postcodes in capitals");
  ok(stayCost({ checkIn: "2026-11-08", checkOut: "2026-11-11", ratePerNight: 80 }) === 240 && stayCost({ checkIn: "2026-11-08", checkOut: "2026-11-11", ratePerNight: null }) === null, "a stay's cost is the rate × nights");
  const t = accommodationTotals([{ paidBy: "us", stays: [{ checkIn: "2026-11-08", checkOut: "2026-11-10", ratePerNight: 50 }] }, { paidBy: "client", stays: [{ checkIn: "2026-11-08", checkOut: "2026-11-09", ratePerNight: 70 }, { checkIn: "2026-11-08", checkOut: "2026-11-09", ratePerNight: null }] }]);
  ok(t.us === 100 && t.client === 70 && t.nights === 4, "totals by who pays, and room-nights");
  ok(stayLine({ hotel: "Premier Inn", checkIn: "2026-11-14", checkOut: "2026-11-15", nights: 1, ref: "BIU5317393", breakfast: true, vanParking: false }) === "Premier Inn, Sat 14 Nov to Sun 15 Nov (1 night), ref BIU5317393, breakfast included", "the line in their email");

  // ── On a booking ────────────────────────────────────────────────────────
  const [, client, , admin] = users;
  const a = await login(admin.email), c = await login(client.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = Date.now().toString(36);
  const made = { plans: [], crew: [], hotels: [] };
  try {
    const content = { days: [{ id: "d1", date: "2099-11-08", label: "" }, { id: "d2", date: "2099-11-10", label: "" }], roles: [{ id: "r1", role: "ZZ Stay LX", type: "freelancer", kit: null }], cells: { "r1:d1": { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null } } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ Stay job ${tag}`, status: "confirmed", content: JSON.stringify(content) } });
    const other = await db.crewPlan.create({ data: { name: `ZZ Stay other ${tag}`, status: "confirmed", content: JSON.stringify(content) } });
    made.plans.push(plan.id, other.id);
    for (const n of ["A", "B"]) made.crew.push((await db.crew.create({ data: { name: `ZZ Stay ${n} ${tag}`, discipline: "LX", worksFor: "psg", workerType: "freelancer", email: `stay-${n.toLowerCase()}-${tag}@example.test` } })).id);
    const tok = n => `zzstay${n}${tag}abcdefghijklmnopqrst`;
    const pa = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "r1", crewId: made.crew[0], dayIds: JSON.stringify(["d1", "d2"]), status: "confirmed", hotel: "none", toldAt: new Date(), token: tok(1) } });
    const pb = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "r1", crewId: made.crew[1], dayIds: JSON.stringify(["d1"]), status: "confirmed", hotel: "booked", toldAt: new Date(), token: tok(2) } });
    const elsewhere = await db.crewPlanPick.create({ data: { planId: other.id, roleId: "r1", crewId: made.crew[1], dayIds: JSON.stringify(["d1"]), status: "confirmed", token: tok(3) } });
    const P = `/api/crew/plans/${plan.id}/accommodation`;

    let d = await json(await a(P));
    ok(d.blocks?.length === 0 && d.people.length === 2 && d.firstDay === "2099-11-08" && d.canEdit === true, "a booking starts with no hotels; its people and dates are there");
    ok((await send(c, P, "POST", { hotel: { name: "ZZ nope" } })).status >= 401, "a client login can't add one");
    let r = await send(a, P, "POST", { hotel: { name: `ZZ Stay Inn ${tag}` } });
    d = await json(r);
    const block = d.blocks?.[0];
    if (block?.hotelId) made.hotels.push(block.hotelId);
    ok(r.status === 201 && block && (await db.hotel.count({ where: { id: block.hotelId } })) === 1, "a new hotel is added to the booking and saved to the Hotels directory");
    const B = `${P}/${block.id}`;
    const body = (stays, extra = {}) => ({ hotel: { name: `ZZ Stay Inn ${tag}`, phone: "+44 330 135 9037", address: "163 The Broadway\nLondon", postcode: "sw19 1ne" }, breakfast: true, vanParking: true, notes: "Late check-in is fine", paidBy: "client", stays, ...extra });
    ok((await send(a, B, "PUT", body([{ pickId: pa.id, checkIn: "2099-11-10", checkOut: "2099-11-08" }]))).status === 400, "check-out before check-in is refused");
    ok((await send(a, B, "PUT", body([{ pickId: elsewhere.id, checkIn: "2099-11-07", checkOut: "2099-11-10" }]))).status === 400, "someone from another booking can't stay here");
    r = await send(a, B, "PUT", body([
      { pickId: pa.id, checkIn: "2099-11-07", checkOut: "2099-11-10", bookingRef: "BIU7131389", ratePerNight: 80 },
      { pickId: pb.id, checkIn: "2099-11-07", checkOut: "2099-11-08", bookingRef: "BIU5317393", ratePerNight: null },
    ]));
    d = await json(r);
    const saved = d.blocks?.[0];
    ok(r.status === 200 && saved.stays.length === 2 && saved.breakfast && saved.vanParking && saved.paidBy === "client" && saved.hotel.postcode === "SW19 1NE", "the hotel saves with its people, breakfast, van parking and who pays");
    const h = await db.hotel.findUnique({ where: { id: block.hotelId } });
    ok(h.phone === "+44 330 135 9037" && h.postcode === "SW19 1NE" && h.vanParking === true, "the hotel's details are kept in the Hotels directory for next time");
    ok((await db.crewPlanPick.findUnique({ where: { id: pa.id } })).hotel === "booked", "someone staying is marked Hotel booked by us");
    ok(d.totals?.client === 240 && d.totals.nights === 4, "the total: £240 the client pays, 4 room-nights");

    // What they see: their own stay, no rate
    const link = await json(await anon(`/api/crew-booking/${pa.token}`));
    const mine = link.job?.stays?.[0];
    ok(mine && mine.hotel === `ZZ Stay Inn ${tag}` && mine.ref === "BIU7131389" && mine.nights === 3 && mine.breakfast && mine.address.includes("SW19 1NE") && !("ratePerNight" in mine), "their link shows their hotel, dates, ref and breakfast, never the rate");
    const bobs = await json(await anon(`/api/crew-booking/${pb.token}`));
    ok(bobs.job?.stays?.length === 1 && bobs.job.stays[0].ref === "BIU5317393", "each person sees only their own stay");

    // Removing the hotel from the booking keeps it in the directory
    r = await send(a, B, "DELETE");
    ok(r.status === 200 && (await db.crewStay.count({ where: { pickId: { in: [pa.id, pb.id] } } })) === 0 && (await db.hotel.count({ where: { id: block.hotelId } })) === 1, "removing a hotel takes its stays; the directory keeps the hotel");
    ok((await a(`/crew/bookings/${plan.id}`)).status === 200, "the booking page opens");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.hotel.deleteMany({ where: { OR: [{ id: { in: made.hotels } }, { name: { startsWith: "ZZ Stay" } }, { name: "ZZ nope" }] } }).catch(() => {});
  }
});
