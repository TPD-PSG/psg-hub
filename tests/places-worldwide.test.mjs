import { run } from "./lib.mjs";
import { placeToHotel, latLngOf } from "../lib/googlePlacesCore.ts";

// Places anywhere in the world on the map and in Nearby (14 Dec 2026): Dublin has no UK postcode, so
// its position comes from a Google pick. Nothing outside is called: the positions are sent as a
// Google pick would send them, and the dev server never looks anything up.
export default () => run("places-worldwide", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const h = placeToHotel({ id: "ChIJqZadLO0OZ0gRoaMeGA61Co0", displayName: { text: "ZZ Theatre" }, formattedAddress: "Grand Canal Square, Dublin, Ireland", location: { latitude: 53.344, longitude: -6.24 } });
  ok(h.lat === 53.344 && h.lng === -6.24, "a Google pick keeps where it is, outside the UK too");
  ok(latLngOf({ latitude: 0, longitude: 0 }) === null && latLngOf({ latitude: 91, longitude: 1 }) === null, "nonsense positions are dropped");

  const tag = Date.now().toString(36).slice(-5);
  const made = {};
  try {
    const a = await login(admin.email);
    let r = await a("/api/venues", { method: "POST", body: JSON.stringify({ name: `ZZ Dublin venue ${tag}`, type: "theatre", city: "Dublin", address: "Grand Canal Square", postcode: "Dublin 2", lat: 53.344, lng: -6.24 }) });
    made.venue = await r.json();
    ok(r.ok && made.venue.lat === 53.344, "a venue saved from a Google pick keeps its position");
    r = await a("/api/hotels", { method: "POST", body: JSON.stringify({ name: `ZZ Dublin hotel ${tag}`, city: "Dublin", address: "Pearse St", lat: 53.343, lng: -6.25 }) });
    made.hotel = await r.json();
    r = await a("/api/suppliers", { method: "POST", body: JSON.stringify({ name: `ZZ Dublin supplier ${tag}`, category: "equipment", address: "Docklands, Dublin", lat: 53.35, lng: -6.23 }) });
    made.sup = await r.json();
    const map = await (await a("/api/map")).json();
    const on = n => map.points.find(p => p.name === n);
    ok(on(made.venue.name) && on(made.hotel.name) && on(made.sup.name), "all three are on the map in Dublin");
    const near = await (await a(`/api/nearby?venueId=${made.venue.id}&miles=5`)).json();
    const names = (near.items ?? []).map(i => i.name);
    ok(names.includes(made.hotel.name) && names.includes(made.sup.name) && near.items.find(i => i.name === made.hotel.name).miles < 1, "Nearby works from a Dublin venue, in miles");
    r = await a(`/api/venues/${made.venue.id}`, { method: "PUT", body: JSON.stringify({ name: made.venue.name, address: "Somewhere else entirely", city: "Dublin", postcode: "Dublin 2" }) });
    let v = await db.venue.findUnique({ where: { id: made.venue.id } });
    ok(r.ok && v.lat === null && v.geoCheckedAt === null, "changing the address forgets the old position");
    r = await a(`/api/venues/${made.venue.id}`, { method: "PUT", body: JSON.stringify({ name: made.venue.name, notes: "ZZ note" }) });
    await db.venue.update({ where: { id: made.venue.id }, data: { lat: 53.344, lng: -6.24 } });
    r = await a(`/api/venues/${made.venue.id}`, { method: "PUT", body: JSON.stringify({ name: made.venue.name, address: "Somewhere else entirely", city: "Dublin", postcode: "Dublin 2", notes: "ZZ again" }) });
    v = await db.venue.findUnique({ where: { id: made.venue.id } });
    ok(v.lat === 53.344, "saving without changing the address keeps it");
    const s = await db.supplier.findUnique({ where: { id: made.sup.id } });
    r = await a(`/api/suppliers/${made.sup.id}`, { method: "PUT", body: JSON.stringify({ name: s.name, category: "equipment", address: "Docklands, Dublin" }) });
    ok(r.ok && (await db.supplier.findUnique({ where: { id: made.sup.id } })).lat === 53.35, "a supplier saved again with the same address keeps it");
    const blank = await db.venue.create({ data: { name: `ZZ Nowhere ${tag}`, type: "theatre", address: "Main Street, Ballygobackwards" } });
    made.blank = blank;
    const map2 = await (await a("/api/map")).json();
    ok(!map2.points.some(p => p.name === blank.name) && (await db.venue.findUnique({ where: { id: blank.id } })).geoCheckedAt === null, "the dev server doesn't look places up on Google");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const k of ["venue", "blank"]) if (made[k]?.id) await db.venue.delete({ where: { id: made[k].id } }).catch(() => {});
    if (made.hotel?.id) await db.hotel.delete({ where: { id: made.hotel.id } }).catch(() => {});
    if (made.sup?.id) await db.supplier.delete({ where: { id: made.sup.id } }).catch(() => {});
  }
});
