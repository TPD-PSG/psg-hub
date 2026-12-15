import { run } from "./lib.mjs";

// The map of venues, suppliers and hotels (14 Dec 2026). Locations are put in the saved postcode
// table first, so nothing is looked up outside.
export default () => run("hub-map", async ({ db, users, login, results, base }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const tag = Date.now().toString(36).slice(-4).toUpperCase().replace(/[^A-Z]/g, "Q");
  const pc = n => `ZZ${n} 2${tag.slice(0, 2)}`;
  const made = {};
  try {
    for (const [n, lat, lng] of [[1, 51.51, -0.12], [2, 53.48, -2.24], [3, 52.48, -1.9]]) await db.postcodeGeo.upsert({ where: { postcode: pc(n) }, create: { postcode: pc(n), lat, lng }, update: {} });
    made.venue = await db.venue.create({ data: { name: `ZZ Map venue ${tag}`, type: "theatre", postcode: pc(1) } });
    made.sup = await db.supplier.create({ data: { name: `ZZ Map supplier ${tag}`, category: "materials", materialTypes: "timber", address: `Mill St, Manchester ${pc(2)}` } });
    made.hotel = await db.hotel.create({ data: { name: `ZZ Map hotel ${tag}`, postcode: pc(3), stars: 3 } });
    made.lost = await db.venue.create({ data: { name: `ZZ Map no postcode ${tag}`, type: "theatre" } });
    // Shows coming to the venue (15 Dec 2026): a tour date to come, a show sitting there, and a past one
    made.tour = await db.production.create({ data: { name: `ZZ Map tour ${tag}`, type: "Play", isTour: true } });
    made.sit = await db.production.create({ data: { name: `ZZ Map sit-down ${tag}`, type: "Musical", venueId: made.venue.id, startDate: new Date("2099-03-01T12:00:00Z"), endDate: new Date("2099-06-01T12:00:00Z") } });
    made.past = await db.production.create({ data: { name: `ZZ Map past ${tag}`, type: "Play", isTour: true } });
    await db.tourStop.create({ data: { productionId: made.tour.id, venueId: made.venue.id, performanceStart: new Date("2099-01-12T12:00:00Z"), performanceEnd: new Date("2099-01-17T12:00:00Z") } });
    await db.tourStop.create({ data: { productionId: made.past.id, venueId: made.venue.id, performanceStart: new Date("2020-01-12T12:00:00Z"), performanceEnd: new Date("2020-01-17T12:00:00Z") } });
    const a = await login(admin.email);
    const j = await (await a("/api/map")).json();
    const find = n => j.points.find(p => p.name === n);
    ok(find(made.venue.name)?.kind === "venue" && find(made.sup.name)?.kind === "supplier" && find(made.hotel.name)?.kind === "hotel", "venues, suppliers and hotels are on the map");
    ok(Math.abs(find(made.sup.name).lat - 53.48) < 0.001 && find(made.sup.name).sub === "timber" && find(made.hotel.name).extra.includes("3★"), "at their postcode, with what they sell and ratings");
    ok(!find(made.lost.name) && j.missing >= 1, "places without a postcode are counted, not shown");
    const coming = find(made.venue.name).shows ?? [];
    ok(coming.map(x => x.name).join() === `ZZ Map tour ${tag},ZZ Map sit-down ${tag}` && coming[0].from === "2099-01-12" && coming[0].to === "2099-01-17", "a venue's dot lists the shows coming in, soonest first, with their dates");
    ok(!coming.some(x => x.name.includes("past")) && find(made.hotel.name).shows === undefined, "shows already gone aren't listed, and only venues have shows");
    const page = await a("/map");
    ok(page.status === 200 && (page.headers.get("content-security-policy") ?? "").includes("tile.openstreetmap.org"), "the map page loads and may show map pictures");
    const other = await a("/venues"); // the Nearby panels show the map too (14 Dec 2026)
    const csp = other.headers.get("content-security-policy") ?? "";
    ok(csp.includes("img-src 'self' data: blob: https://tile.openstreetmap.org") && /script-src 'self'/.test(csp) && /connect-src 'self'/.test(csp), "other pages may show map pictures, but still no outside scripts or data");
    const f = await login(freelancer.email);
    ok((await f("/api/map")).status === 403, "freelancers can't see the map's data");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const k of ["tour", "sit", "past"]) if (made[k]) await db.production.delete({ where: { id: made[k].id } }).catch(() => {});
    for (const k of ["venue", "lost"]) if (made[k]) await db.venue.delete({ where: { id: made[k].id } }).catch(() => {});
    if (made.sup) await db.supplier.delete({ where: { id: made.sup.id } }).catch(() => {});
    if (made.hotel) await db.hotel.delete({ where: { id: made.hotel.id } }).catch(() => {});
    await db.postcodeGeo.deleteMany({ where: { postcode: { startsWith: "ZZ" } } }).catch(() => {});
  }
});
