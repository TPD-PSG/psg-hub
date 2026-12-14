import { run } from "./lib.mjs";
import { buildVenuePack, overlaps, packFilename } from "../lib/venuePackCore.ts";

// Venue pack per tour stop (14 Dec 2026)
export default () => run("venue-pack", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  // ── Worked out ──
  const b = { checkIn: "2026-03-01", checkOut: "2026-03-05" };
  ok(overlaps(b, "2026-03-04", "2026-03-08") && overlaps(b, "2026-03-06", "2026-03-10") && !overlaps(b, "2026-03-07", "2026-03-10") && !overlaps(b, null, null), "hotels count when they overlap the stop (the night before included)");
  ok(packFilename("ZZ Show", 3, "The Lyceum!") === "ZZ Show stop 3 The Lyceum venue pack.pdf", "a tidy file name");
  const pack = buildVenuePack({
    production: { name: "ZZ Show", logoUrl: null },
    stop: { stopNumber: 2, loadInDate: "2026-03-02T00:00:00Z", startDate: null, endDate: "2026-03-08T00:00:00Z", performanceStart: "2026-03-03T00:00:00Z", performanceEnd: "2026-03-07T00:00:00Z", notes: "Park on the side street" },
    venue: { name: "ZZ Hall", city: "Leeds", techSpecUrl: null, address: "1 Road", postcode: "LS1 1AA", phone: null, email: null, website: null, capacity: 900, aliases: "Old name", operator: "ZZ Group" },
    dropOff: { dockType: "level", heightLimitMm: 4200 }, detail: { stageWidthMm: 12000, stageType: "proscenium" },
    contacts: [{ name: "ZZ Tech", role: "Technical manager", phone: "0100", email: null, notes: null }],
    rider: { sections: [{ id: "a", kind: "text", key: null, title: "Lighting", body: "", hidden: false }, { id: "b", kind: "text", key: null, title: "Hidden", body: "", hidden: true }], crewCalls: [{ id: "c", phase: "load_in", when: "08:00", lines: [{ dept: "Stage", count: 6 }], note: "" }] },
    venueNotes: { a: "Bring the extra bar", b: "never shown" },
    hotels: [],
  });
  const titles = pack.blocks.map(x => x.title), text = JSON.stringify(pack.blocks);
  ok(titles[0] === "Dates" && titles.includes("Venue") && titles.includes("Get-in and unloading") && titles.includes("Stage") && titles.includes("Venue contacts"), "dates, venue, get-in, stage and contacts are in it");
  ok(!titles.includes("Directory details") && !text.includes("Old name"), "the directory's own housekeeping is left out");
  ok(text.includes("Bring the extra bar") && !text.includes("never shown") && text.includes("6 Stage"), "this venue's rider notes (not hidden sections) and the crew calls");
  ok(!/contra/i.test(text), "no money (contras) in the pack");

  // ── The Hub ──
  const made = {};
  try {
    const a = await login(admin.email), m = await login(member.email);
    made.venue = await db.venue.create({ data: { name: "ZZ Pack Venue", type: "theatre", city: "York", dropOff: { create: { dockType: "street" } } } });
    made.prod = await db.production.create({ data: { name: "ZZ Pack Show", type: "Musical" } });
    made.stop = await db.tourStop.create({ data: { productionId: made.prod.id, venueId: made.venue.id, stopNumber: 1, loadInDate: new Date("2027-02-01"), endDate: new Date("2027-02-06"), contraEstimate: 5000 } });
    made.hotel = await db.hotel.create({ data: { name: "ZZ Pack Hotel" } });
    await db.hotelBooking.createMany({ data: [
      { hotelId: made.hotel.id, productionId: made.prod.id, guestName: "ZZ In", checkIn: new Date("2027-01-31"), checkOut: new Date("2027-02-03") },
      { hotelId: made.hotel.id, productionId: made.prod.id, guestName: "ZZ Out", checkIn: new Date("2027-03-01"), checkOut: new Date("2027-03-03") },
    ] });
    const r = await a(`/api/tour-stops/${made.stop.id}/pack`), j = await r.json(), t = JSON.stringify(j);
    ok(r.status === 200 && j.venue === "ZZ Pack Venue" && j.stop === 1 && t.includes("Street level"), "the pack for a stop comes back with the venue's get-in");
    ok(t.includes("ZZ In") && !t.includes("ZZ Out") && !t.includes("5000"), "hotels for those dates only, and no contra");
    ok((await m(`/api/tour-stops/${made.stop.id}/pack`)).status === 403, "someone not on the show can't get it");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.hotel) await db.hotel.delete({ where: { id: made.hotel.id } }).catch(() => {});
    if (made.venue) await db.venue.delete({ where: { id: made.venue.id } }).catch(() => {});
  }
});
