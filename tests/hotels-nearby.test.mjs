import { run } from "./lib.mjs";
import { cleanPostcode, postcodeIn, milesBetween, milesLabel, plot, readHotelRatings } from "../lib/geoCore.ts";
import { roomingLists, nightsOf } from "../lib/roomingListCore.ts";

// Hotels: distance, ratings, rooming lists; and what's near a stop (14 Dec 2026). Postcode locations
// are put in the saved table first, so nothing is looked up outside.
export default () => run("hotels-nearby", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  ok(cleanPostcode(" sw1a1aa ") === "SW1A 1AA" && cleanPostcode("nope") === null, "postcodes are tidied");
  ok(postcodeIn("Stage Door, 1 Long Acre, London WC2E 9LH") === "WC2E 9LH", "a postcode is found in an address");
  const m = milesBetween({ lat: 51.5074, lng: -0.1278 }, { lat: 52.4862, lng: -1.8904 });
  ok(m > 98 && m < 104 && milesLabel(0.42) === "0.4 miles" && milesLabel(27.6) === "28 miles", "miles as the crow flies (London to Birmingham about 101)");
  const c = plot({ lat: 51.5, lng: -0.1 }, { lat: 51.5, lng: -0.1 }, 10);
  ok(c.x === 0.5 && c.y === 0.5, "the centre sits in the middle of the map");
  ok("error" in readHotelRatings({ stars: 6 }) && readHotelRatings({ stars: "4", teamRating: "", teamNote: " Quiet " }).teamNote === "Quiet", "ratings are 1 to 5");
  ok(nightsOf("2026-03-01", "2026-03-04").length === 3, "three nights from the 1st to the 4th");
  const rl = roomingLists([
    { hotelId: 1, guest: "B", roomType: "Double", checkIn: "2026-03-02", checkOut: "2026-03-04", ref: null, notes: null },
    { hotelId: 1, guest: "A", roomType: "Twin", checkIn: "2026-03-01", checkOut: "2026-03-03", ref: "X1", notes: null },
    { hotelId: 2, guest: "C", roomType: null, checkIn: "2026-03-01", checkOut: "2026-03-02", ref: null, notes: null },
  ]);
  const h1 = rl.find(l => l.hotelId === 1);
  ok(rl.length === 2 && h1.guests[0].guest === "A" && h1.roomNights === 4 && h1.nights.find(n => n.night === "2026-03-02").rooms === 2, "a rooming list per hotel, with rooms each night");

  const tag = Date.now().toString(36).slice(-4).toUpperCase().replace(/[^A-Z]/g, "Q");
  const pc = s => `ZZ${s} 1${tag.slice(0, 2).padEnd(2, "Q")}`; // made-up postcodes, only in the saved table
  const made = {};
  try {
    const at = { [pc(1)]: [51.5074, -0.1278], [pc(2)]: [51.5155, -0.1419], [pc(3)]: [51.52, -0.10], [pc(9)]: [52.4862, -1.8904] };
    for (const [postcode, [lat, lng]] of Object.entries(at)) await db.postcodeGeo.upsert({ where: { postcode }, create: { postcode, lat, lng }, update: { lat, lng, found: true } });
    made.venue = await db.venue.create({ data: { name: `ZZ Nearby venue ${tag}`, city: "London", type: "theatre", postcode: pc(1) } });
    made.near = await db.hotel.create({ data: { name: `ZZ Near hotel ${tag}`, postcode: pc(2), stars: 4, teamRating: 5, teamNote: "Van parking" } });
    made.far = await db.hotel.create({ data: { name: `ZZ Far hotel ${tag}`, postcode: pc(9) } });
    made.sup = await db.supplier.create({ data: { name: `ZZ Nearby supplier ${tag}`, address: `1 Test Road, London ${pc(3)}` } });
    const a = await login(admin.email);
    let d = await (await a(`/api/nearby?venueId=${made.venue.id}&miles=10`)).json();
    const names = d.items.map(i => i.name);
    ok(names.includes(made.near.name) && names.includes(made.sup.name) && !names.includes(made.far.name), "hotels and suppliers nearby are listed, far ones aren't");
    const near = d.items.find(i => i.name === made.near.name);
    ok(near.miles > 0.5 && near.miles < 1.5 && near.stars === 4 && near.teamRating === 5, "with the distance and ratings");
    ok(!names.includes(made.venue.name), "the venue itself isn't listed");
    d = await (await a(`/api/nearby?postcode=${encodeURIComponent(pc(1).toLowerCase())}&kinds=hotels&miles=200`)).json();
    ok(d.items.some(i => i.name === made.far.name) && d.items.every(i => i.kind === "hotel"), "by postcode, only hotels, further out");
    ok((await a("/api/nearby?postcode=nope")).status === 400, "a postcode is needed");
    let r = await a(`/api/hotels/${made.far.id}`, { method: "PUT", body: JSON.stringify({ name: made.far.name, postcode: pc(9), stars: "3", teamRating: "2", teamNote: "Noisy bar" }) });
    const far = await db.hotel.findUnique({ where: { id: made.far.id } });
    ok(r.ok && far.stars === 3 && far.teamRating === 2 && far.teamNote === "Noisy bar", "a hotel's ratings are saved");
    ok((await a(`/api/hotels/${made.far.id}`, { method: "PUT", body: JSON.stringify({ name: made.far.name, stars: 9 }) })).status === 400, "bad stars are refused");
    const f = await login(freelancer.email);
    ok((await f(`/api/nearby?venueId=${made.venue.id}`)).status >= 400, "freelancers can't look nearby");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const k of ["near", "far"]) if (made[k]) await db.hotel.delete({ where: { id: made[k].id } }).catch(() => {});
    if (made.sup) await db.supplier.delete({ where: { id: made.sup.id } }).catch(() => {});
    if (made.venue) await db.venue.delete({ where: { id: made.venue.id } }).catch(() => {});
    await db.postcodeGeo.deleteMany({ where: { postcode: { startsWith: "ZZ" } } }).catch(() => {});
  }
});
