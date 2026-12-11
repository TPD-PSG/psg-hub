import { run } from "./lib.mjs";

// Rentals website, stage 6 (11 Dec 2026): vans already going your way. Night Run sends its trips with
// spare space (full list each time, its own sync token); the website sees only the day, town and
// postcode area with the delivery discount; a basket can pick a van, and the quote says so.
// Needs NIGHT_RUN_SYNC_TOKEN (32+ chars) for the dev server and the tests, like night-run-sync.
const TOKEN = process.env.NIGHT_RUN_SYNC_TOKEN ?? "";

export default () => run("rentals-vans", async ({ db, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  let entity = null;
  const tag = `test-van-${Date.now()}`;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const C = await import("../lib/rentalVansCore.ts");
    ok(C.postcodeArea("M3 4LZ") === "M3" && C.postcodeArea("sw1a 1aa") === "SW1A" && C.postcodeArea("B1") === "B1" && C.postcodeArea("not a postcode") === null, "only the postcode area is kept");
    ok("error" in C.parseTrips({}) && "error" in C.parseTrips({ trips: [{ id: "a", date: "2027-13-40", town: "X" }] }) && "error" in C.parseTrips({ trips: [{ id: "a", date: "2027-01-04" }] }), "a trip needs an id, a real date and a town");
    const p = C.parseTrips({ trips: [{ id: "a", date: "2027-01-04T08:00:00Z", town: "  Manchester ", postcode: "M3 4LZ", client: "Secret Co" }, { id: "a", date: "2027-01-05", town: "Leeds" }] });
    ok(p.trips.length === 1 && p.trips[0].day === "2027-01-04" && p.trips[0].town === "Manchester" && p.trips[0].postcode === "M3" && !("client" in p.trips[0]), "trips cleaned, one each, nothing else kept");
    ok(C.vanLine({ day: "2027-01-04", town: "Manchester", postcode: "M3" }, 30) === "Mon 4 Jan: Manchester (M3), 30% off delivery", "the line on the quote");
    ok(C.vanFits("2027-01-04", "2027-01-04") && C.vanFits("2027-01-01", "2027-01-04") && !C.vanFits("2026-12-31", "2027-01-04") && !C.vanFits("2027-01-05", "2027-01-04"), "a van fits a hire starting that day or up to 3 days after");
    ok(C.readVanPct("30") === 30 && C.readVanPct(0) === null && C.readVanPct(101) === null, "discount 1 to 100%");

    // ── From Night Run ───────────────────────────────────────────────────────
    if (TOKEN.length < 32) { results.push("FAIL  rentals-vans needs NIGHT_RUN_SYNC_TOKEN (32+ chars) set for the dev server and the tests"); return; }
    const nr = body => anon("/api/integrations/night-run/van-trips", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) });
    ok((await anon("/api/integrations/night-run/van-trips", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{\"trips\":[]}" })).status === 401, "Night Run's token is needed");
    const day = n => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
    let r = await nr({ trips: [
      { id: `${tag}-1`, date: day(3), town: "Manchester", postcode: "M3 4LZ", fromTown: "Stoke", note: "Half a Luton free" },
      { id: `${tag}-2`, date: day(60), town: "Glasgow", postcode: "G2 1AA" },
    ] });
    let j = await r.json();
    ok(r.status === 200 && j.saved === 2, "Night Run sends its trips with space");

    entity = await db.entity.create({ data: { name: "Rentals vans test co", shortName: "RV", slug: "rentals-vans-test", hasSpace: true, spaceKind: "rentals" } });
    const prod = await db.rentalProduct.create({ data: { entityId: entity.id, name: "Van Test Spot", category: "Lighting", dayRate: 100, weekRate: 300, onWebsite: true, webSlug: "rv-test-spot" } });
    await db.rentalUnit.createMany({ data: [1, 2].map(n => ({ productId: prod.id, barcode: `RVTEST${prod.id}-${n}`, status: "available" })) });
    j = await (await anon("/api/rentals-web/vans?space=rentals-vans-test")).json();
    const man = j.vans?.find(v => v.town === "Manchester");
    ok(j.pct === 30 && man?.postcode === "M3" && man.day === day(3) && !("note" in man) && !("fromTown" in man) && !j.vans.some(v => v.town === "Glasgow"), "the website sees the next 6 weeks: day, town and postcode area only, 30% off");

    const admin = await login("test-admin@example.test");
    r = await admin("/api/spaces/rentals-vans-test/rentals/vans", { method: "PUT", body: JSON.stringify({ pct: 25 }) });
    ok(r.status === 200 && (await (await anon("/api/rentals-web/vans?space=rentals-vans-test")).json()).pct === 25, "the discount is a setting");
    ok((await admin("/api/spaces/rentals-vans-test/rentals/vans", { method: "PUT", body: JSON.stringify({ pct: 0 }) })).status === 400, "…of 1 to 100%");
    j = await (await admin("/api/spaces/rentals-vans-test/rentals/vans")).json();
    ok(j.vans.find(v => v.town === "Manchester")?.note === "Half a Luton free" && j.lastFromNightRun, "the rentals team sees the note and when Night Run last sent them");
    ok((await anon("/api/spaces/rentals-vans-test/rentals/vans")).status !== 200, "…and only the team");

    // ── A basket on a van ────────────────────────────────────────────────────
    const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const send = (extra, n = 0) => anon("/api/rentals-web/request?space=rentals-vans-test", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `${ip}${n}`, origin: "https://production-solutions.group" },
      body: JSON.stringify({ from: day(4), to: day(6), items: [{ slug: "rv-test-spot", quantity: 1 }], name: "Van Example", email: "van@example.test", startedAt: String(Date.now() - 60_000), deliveryTo: "Opera House, Manchester", ...extra }) });
    r = await send({ delivery: "van" });
    ok(r.status === 400 && (await r.json()).field === "vanTripId", "on a van, they must pick which");
    r = await send({ delivery: "van", vanTripId: man.id });
    const h = await db.rentalHire.findFirst({ where: { entityId: entity.id, vanTripId: man.id } });
    ok(r.status === 201 && h?.notes.includes("Van already going your way (") && h.notes.includes("Manchester (M3), 25% off delivery"), "the quote has the van and the discount in its notes");

    const gla = await db.rentalVanTrip.findFirst({ where: { externalId: `${tag}-2` } });
    r = await send({ delivery: "van", vanTripId: gla.id }, 2);
    ok(r.status === 400 && (await r.json()).error.includes("too early or too late"), "a van that doesn't get there near the hire's first day can't be picked");
    // Unticked in Night Run: off the website
    r = await nr({ trips: [{ id: `${tag}-2`, date: day(60), town: "Glasgow" }] });
    j = await r.json();
    ok(j.removed === 1 && !(await (await anon("/api/rentals-web/vans?space=rentals-vans-test")).json()).vans.some(v => v.id === man.id), "a trip no longer on Night Run's list comes off the website");
    r = await send({ delivery: "van", vanTripId: man.id }, 3);
    ok(r.status === 400, "…and can't be picked any more");
  } finally {
    await db.rentalVanTrip.deleteMany({ where: { externalId: { startsWith: tag } } });
    if (entity) {
      await db.rentalOfferSettings.deleteMany({ where: { entityId: entity.id } });
      await db.notification.deleteMany({ where: { title: { contains: "Website quote request from Van Example" } } }).catch(() => null);
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.rentalUnit.deleteMany({ where: { product: { entityId: entity.id } } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(e => results.push(`FAIL  cleanup: ${e.message}`));
    }
  }
});
