import { run } from "./lib.mjs";
import { placeHits, placeToHotel, cleanQuery, isPlaceId } from "../lib/googlePlacesCore.ts";

// Hotels from Google (8 Dec 2026, Toby, like TeamTrack's map-pin +). The Google replies here are
// samples: the tests never call Google. Own test data, removed at the end.
export default () => run("hotel-google", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const pid = "ChIJzzTestPlaceWimbledon01";

  ok(cleanQuery("  premier   inn  ") === "premier inn" && cleanQuery("a") === null && cleanQuery("x".repeat(200)).length === 120, "a search is tidied: 2 to 120 letters");
  ok(isPlaceId(pid) && !isPlaceId("../etc") && !isPlaceId("short"), "only a Google place id is asked about");
  const hits = placeHits({ places: [{ id: pid, displayName: { text: "Premier Inn London Wimbledon (Broadway) hotel" }, formattedAddress: "163 The Broadway, London SW19 1NE, UK" }, { id: "bad id!", displayName: { text: "Nope" } }] });
  ok(hits.length === 1 && hits[0].name.startsWith("Premier Inn") && hits[0].address.includes("SW19"), "search results: name and address, odd ones left out");
  const h = placeToHotel({
    id: pid, displayName: { text: "Premier Inn London Wimbledon (Broadway) hotel" }, formattedAddress: "163 The Broadway, London SW19 1NE, UK",
    addressComponents: [{ longText: "163", types: ["street_number"] }, { longText: "The Broadway", types: ["route"] }, { longText: "London", types: ["postal_town"] }, { longText: "sw19 1ne", types: ["postal_code"] }, { longText: "United Kingdom", types: ["country"] }],
    nationalPhoneNumber: "0333 321 3104", websiteUri: "https://www.premierinn.com/gb/en/hotels/england/greater-london/london/london-wimbledon-broadway.html",
  });
  ok(h.name.startsWith("Premier Inn") && h.address === "163 The Broadway" && h.city === "London" && h.postcode === "SW19 1NE" && h.phone === "0333 321 3104" && h.website.startsWith("https://") && h.googlePlaceId === pid, "a place becomes a hotel: street, town, postcode, phone and website apart");
  const bare = placeToHotel({ id: pid, displayName: { text: "Travelodge" }, formattedAddress: "Station Rd, Leeds LS1 4DY, UK", addressComponents: [{ longText: "Leeds", types: ["postal_town"] }, { longText: "LS1 4DY", types: ["postal_code"] }], websiteUri: "javascript:alert(1)" });
  ok(bare.address === "Station Rd" && bare.website === null && placeToHotel({ id: pid }) === null, "no street parts: the address line without town and postcode; only web links kept");

  // The search page: PSG staff only; without the Google key it says it isn't switched on
  const [, client, member, admin] = users;
  const a = await login(admin.email), c = await login(client.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  ok((await c("/api/hotel-search?q=premier")).status >= 401, "a client login can't search");
  if (!process.env.GOOGLE_PLACES_API_KEY) {
    const r = await m("/api/hotel-search?q=premier");
    ok(r.status === 503 && (await json(r)).configured === false, "with no Google key, staff are told to add it by hand");    const v = await m("/api/hotel-search?q=grand+theatre&kind=venue"); // venues too (14 Dec 2026)
    ok(v.status === 503 && /venue by hand/.test((await json(v)).error ?? ""), "venues: the same, worded for a venue");
  }
  ok((await c("/api/hotel-search?q=grand&kind=venue")).status >= 401, "a client login can't search for venues either");
  if (!process.env.GOOGLE_PLACES_API_KEY) {
    const sp = await m("/api/hotel-search?q=travis+perkins&kind=supplier"); // suppliers too (14 Dec 2026)
    ok(sp.status === 503 && /supplier by hand/.test((await json(sp)).error ?? ""), "suppliers: the same, worded for a supplier");
  }

  // Added from Google twice: one hotel in the directory
  const made = { plans: [], hotels: [] };
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  try {
    const plan = await db.crewPlan.create({ data: { name: "ZZ Google stay", status: "quote", content: JSON.stringify({ days: [{ id: "d1", date: "2099-11-08", label: "" }], roles: [], cells: {} }) } });
    made.plans.push(plan.id);
    const P = `/api/crew/plans/${plan.id}/accommodation`;
    let r = await send(a, P, "POST", { hotel: { ...h, name: "ZZ Google Inn" } });
    let d = await json(r);
    const first = d.blocks?.[0]?.hotelId;
    if (first) made.hotels.push(first);
    const saved = first ? await db.hotel.findUnique({ where: { id: first } }) : null;
    ok(r.status === 201 && saved?.googlePlaceId === pid && saved.postcode === "SW19 1NE" && saved.website?.startsWith("https://"), "a hotel found on Google is saved with its details and place");
    r = await send(a, P, "POST", { hotel: { ...h, name: "ZZ Google Inn" } });
    d = await json(r);
    ok(r.status === 201 && d.blocks.length === 2 && d.blocks[1].hotelId === first && (await db.hotel.count({ where: { googlePlaceId: pid } })) === 1, "the same Google place again uses the directory's copy");
    r = await send(a, "/api/hotels", "POST", { name: "ZZ Google Inn", googlePlaceId: pid });
    ok(r.status === 200 && (await json(r)).id === first, "the Hotels page doesn't add it twice either");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.hotel.deleteMany({ where: { OR: [{ id: { in: made.hotels } }, { googlePlaceId: pid }, { name: { startsWith: "ZZ Google" } }] } }).catch(() => {});
  }
});
