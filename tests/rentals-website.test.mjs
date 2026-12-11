import { run } from "./lib.mjs";

// Rentals website, stage 1 (11 Dec 2026): the "Show on the website" tick, bulk show/hide, the website
// photo, and the public kit feed and availability check the PSG website reads.
export default () => run("rentals-website", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, , admin] = users;
  const a = await login(admin.email), f = await login(free.email), c = await login(client.email);
  const json = async r => { const t = await r.text(); try { return JSON.parse(t); } catch { throw new Error(`${r.status} ${r.url} ${t.slice(0, 200)}`); } };
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const W = await import("../lib/rentalsWebCore.ts");
    ok(W.webSlugOf("Robe MegaPointe (Spot) & Case") === "robe-megapointe-spot-and-case", "web address from the name");
    ok(W.uniqueSlug("Cable", new Set(["cable", "cable-2"])) === "cable-3", "a web address no other item has");
    ok(W.guidePrice(3, 85, null) === 255 && W.guideBasis(3, 85, null) === "3 days", "no week rate: priced by the day (no 3-day rule)");
    ok(W.guidePrice(7, 85, 255) === 255 && W.guideBasis(7, 85, 255) === "1 week", "a week costs the Hub's week rate");
    ok(W.guidePrice(9, 85, 255) === 425 && W.guideBasis(9, 85, 255) === "1 week + 2 days", "9 days: a week and 2 days");
    ok(W.guidePrice(4, 85, 255) === 255 && W.guideBasis(4, 85, 255) === "4 days (week rate)" && W.guideBasis(2, 85, 255) === "2 days", "days never cost more than a week");
    ok(W.guideBasis(14, 85, 255) === "2 weeks" && W.guideBasis(11, 85, 255) === "1 week + 4 days (week rate)", "weeks, and leftover days at the week rate");
    ok(W.guidePrice(9, null, 100) === 200 && W.guidePrice(3, null, null) === null, "week rate only: whole weeks; no rates: price on request");
    ok(JSON.stringify(W.boxLines("- Fixture\n\n• Lead \n")) === '["Fixture","Lead"]', "in the box: one per line, bullets dropped");

    // ── Ticking kit ──────────────────────────────────────────────────────────
    entity = await db.entity.create({ data: { name: "Rentals web test co", shortName: "RW", slug: "rentals-web-test", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-web-test/rentals", Q = "?space=rentals-web-test";
    let r = await send(a, `${S}/products`, "POST", { name: "Test Spot 470", category: "Lighting", dayRate: 85, weekRate: 255, count: 4, onWebsite: true, webSpec: "470W LED spot", inTheBox: "Fixture\nPowercon lead" });
    const spot = await json(r);
    ok(r.status === 201 && spot.onWebsite === true && !("photoData" in spot), "a product can be ticked for the website when added");
    const cable = await json(await send(a, `${S}/products`, "POST", { name: "Test Cable 10m", category: "Cable", dayRate: 2, count: 10 }));
    ok(cable.onWebsite === false, "new kit starts unticked");
    const spotRow = await db.rentalProduct.findUnique({ where: { id: spot.id } });
    ok(spotRow.webSlug === "test-spot-470", "ticked kit gets a web address");

    let feed = await json(await anon(`/api/rentals-web/kit${Q}`));
    let item = feed.items?.find(i => i.slug === "test-spot-470");
    ok(feed.items?.length === 1 && item && item.dayRate === 85 && item.weekRate === 255 && item.stock === 4, "the feed has the ticked kit only, with its prices and stock (no sign-in)");
    ok(item?.spec === "470W LED spot" && JSON.stringify(item?.inTheBox) === '["Fixture","Powercon lead"]' && item?.photo === null && item?.isNew === true, "the feed has its spec, what's in the box, no photo yet, and new");
    ok(!JSON.stringify(feed).match(/entityId|photoData|replacementCost|"id":/), "the feed carries nothing internal");

    // Bulk show / hide
    ok((await send(f, `${S}/products/website`, "POST", { ids: [cable.id], on: true })).status >= 400, "a freelancer can't show kit on the website");
    ok((await send(c, `${S}/products/website`, "POST", { ids: [cable.id], on: true })).status >= 400, "a client can't either");
    ok((await send(a, `${S}/products/website`, "POST", { ids: [], on: true })).status === 400, "bulk needs some kit ticked");
    r = await send(a, `${S}/products/website`, "POST", { ids: [cable.id, spot.id], on: true });
    ok(r.status === 200 && (await json(r)).changed === 2, "show several on the website at once");
    feed = await json(await anon(`/api/rentals-web/kit${Q}`));
    ok(feed.items.length === 2 && feed.items.some(i => i.slug === "test-cable-10m" && i.weekRate === null), "both in the feed; no week rate shows as none");
    await send(a, `${S}/products/website`, "POST", { ids: [cable.id], on: false });
    feed = await json(await anon(`/api/rentals-web/kit${Q}`));
    ok(feed.items.length === 1 && (await db.rentalProduct.findUnique({ where: { id: cable.id } })).webSlug === "test-cable-10m", "hide takes it off; its web address is kept");

    // ── Photo ────────────────────────────────────────────────────────────────
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    ok((await send(f, `/api/rentals/products/${spot.id}/photo`, "POST", { photo: { name: "x.png", dataUrl: png } })).status >= 400, "a freelancer can't add a photo");
    ok((await send(a, `/api/rentals/products/${spot.id}/photo`, "POST", { photo: { name: "x.svg", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" } })).status === 400, "only JPEG, PNG or WebP photos");
    ok((await send(a, `/api/rentals/products/${spot.id}/photo`, "POST", { photo: { name: "spot.png", dataUrl: png } })).status === 201, "staff add the website photo");
    feed = await json(await anon(`/api/rentals-web/kit${Q}`));
    const url = feed.items[0].photo;
    ok(typeof url === "string" && url.includes("/api/rentals-web/photo/test-spot-470?v="), "the feed links to the photo");
    r = await anon(`/api/rentals-web/photo/test-spot-470`);
    ok(r.status === 200 && r.headers.get("content-type") === "image/png", "the photo is public while the item is ticked");
    ok((await anon(`/api/rentals-web/photo/test-cable-10m`)).status === 404, "no photo for hidden kit");
    const data = await json(await a(S));
    ok(!JSON.stringify(data.products).includes("photoData") && data.products.find(p => p.id === spot.id)?.photoAt, "the kit list says there's a photo without sending it");

    // ── Availability ─────────────────────────────────────────────────────────
    await db.rentalHire.create({ data: { entityId: entity.id, number: "RW-T-1", title: "Held", status: "confirmed", outDate: new Date("2027-05-03T00:00:00Z"), returnDate: new Date("2027-05-05T00:00:00Z"), lines: { create: [{ productId: spot.id, quantity: 3 }] } } });
    await db.rentalHire.create({ data: { entityId: entity.id, number: "RW-T-2", title: "Pencil", status: "quote", outDate: new Date("2027-05-01T00:00:00Z"), returnDate: new Date("2027-05-10T00:00:00Z"), lines: { create: [{ productId: spot.id, quantity: 1 }] } } });
    r = await anon(`/api/rentals-web/availability${Q}&from=2027-05-01&to=2027-05-07`);
    let av = await json(r);
    item = av.items?.find(i => i.slug === "test-spot-470");
    ok(r.status === 200 && av.days === 7 && item?.stock === 4 && item?.free === 1, "free on every day of the dates: confirmed hires hold kit, quotes don't");
    ok(item?.guide === 255 && item?.basis === "1 week", "the guide price for those dates");
    ok(!av.items.some(i => i.slug === "test-cable-10m") && !JSON.stringify(av).match(/Held|RW-T/), "hidden kit and hire names stay out");
    av = await json(await anon(`/api/rentals-web/availability${Q}&from=2027-05-06&to=2027-05-08&items=test-spot-470`));
    ok(av.items.length === 1 && av.items[0].free === 4 && av.items[0].guide === 255 && av.items[0].basis === "3 days (week rate)", "other dates: all free; one item asked for");
    ok((await anon(`/api/rentals-web/availability${Q}&from=2027-05-08&to=2027-05-01`)).status === 400, "return before start is refused");
    ok((await anon(`/api/rentals-web/availability${Q}&from=2020-01-01&to=2020-01-02`)).status === 400, "past dates are refused");
    ok((await anon(`/api/rentals-web/availability${Q}&from=2027-01-01&to=2027-06-01`)).status === 400, "more than 92 days is refused");
    ok((await anon(`/api/rentals-web/availability${Q}`)).status === 400, "dates are needed");

    // Untick from the product form
    r = await send(a, `/api/rentals/products/${spot.id}`, "PATCH", { onWebsite: false });
    feed = await json(await anon(`/api/rentals-web/kit${Q}`));
    ok(r.status === 200 && feed.items.length === 0 && (await anon(`/api/rentals-web/photo/test-spot-470`)).status === 404, "untick in the form: off the feed, photo no longer public");
  } finally {
    if (entity) {
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(e => results.push(`FAIL  cleanup: ${e.message}`));
    }
  }
});
