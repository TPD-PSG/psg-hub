import { run } from "./lib.mjs";

// Rentals website, stage 4 (11 Dec 2026): weekly offers. Quiet kit is suggested at the set % off,
// the office approves, and the offer price then counts on the website (feed, availability, requests)
// and in Hub quotes, only for hires within the offer's dates, and not once it's over.
export default () => run("rentals-offers", async ({ db, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  let entity = null;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const C = await import("../lib/rentalOffersCore.ts");
    ok(C.nextFriday(new Date("2027-03-04T09:00:00Z")) === "2027-03-05" && C.nextFriday(new Date("2027-03-05T09:00:00Z")) === "2027-03-12" && C.nextFriday(new Date("2027-03-01T09:00:00Z")) === "2027-03-05", "the next Friday: tomorrow on a Thursday, a week on from a Friday");
    const dd = C.defaultOfferDates(new Date("2027-03-04T09:00:00Z"));
    ok(dd.from === "2027-03-05" && dd.to === "2027-04-01", "a new offer: Friday for 4 weeks (to the Thursday)");
    const days = n => Array.from({ length: 28 }, (_, i) => ({ held: i < n ? 1 : 0, pencilled: 0 }));
    ok(C.suggestPct(C.quietness(4, days(0)), 4) === 40, "nothing booked all 4 weeks: 40% off");
    ok(C.suggestPct(C.quietness(4, days(7)), 4) === 25, "1 of 4 booked for a week (still quiet each day): 25% off");
    ok(C.suggestPct(C.quietness(1, days(7)), 1) === 25 && C.suggestPct(C.quietness(1, days(8)), 1) === null, "a single unit: busy 7 of 28 days is still quiet, 8 isn't");
    ok(C.suggestPct(C.quietness(0, days(0)), 0) === null, "no units in service: never offered");
    ok(C.suggestPct(C.quietness(4, days(0)), 4, { quietPct: 10, veryQuietPct: 30, autoFill: true }) === 30, "the suggested % is a setting");
    const offer = { status: "approved", startsOn: "2027-03-05", endsOn: "2027-04-01", allPct: 20, items: [{ productId: 1, pct: null }, { productId: 2, pct: 35 }] };
    ok(C.offerPctFor([offer], 1, "2027-03-06", "2027-03-08") === 20 && C.offerPctFor([offer], 2, "2027-03-06", "2027-03-08") === 35, "its own % off, or the offer's % for all");
    ok(C.offerPctFor([offer], 1, "2027-03-04", "2027-03-08") === null && C.offerPctFor([offer], 1, "2027-03-30", "2027-04-02") === null, "a hire starting before or ending after the offer gets no offer price");
    ok(C.offerPctFor([{ ...offer, status: "draft" }], 1, "2027-03-06", "2027-03-08") === null && C.offerPctFor([offer], 3, "2027-03-06", "2027-03-08") === null, "a draft counts for nothing; kit not on it neither");
    ok(C.offerPctFor([offer, { ...offer, allPct: 30 }], 1, "2027-03-06", "2027-03-08") === 30, "on two offers: the bigger % off");
    ok(C.showingOffer([offer], 2, "2027-03-10")?.from === "2027-03-10" && C.showingOffer([offer], 2, "2027-04-02") === null, "on the website from today until its last day, then gone by itself");
    ok(C.readPct("25") === 25 && C.readPct(0) === null && C.readPct(95) === null && C.readPct("x") === null, "% off: 1 to 90");
    ok(C.offerPrice(85, 40) === 51 && C.offerPrice(85, null) === 85, "offer price to the penny");
    ok(C.checkOfferDates("2027-03-05", "2027-03-01", "2027-01-01") && C.checkOfferDates("2026-01-01", "2026-01-02", "2027-01-01") && C.checkOfferDates("2027-03-05", "2027-04-01", "2027-01-01") === null, "offer dates: in order, not gone");

    // ── In the Hub ───────────────────────────────────────────────────────────
    const admin = await login("test-admin@example.test");
    entity = await db.entity.create({ data: { name: "Rentals offers test co", shortName: "RO", slug: "rentals-offers-test", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-offers-test/rentals";
    const mkProduct = (name, slug, onWebsite = true) => db.rentalProduct.create({ data: { entityId: entity.id, name, category: "Lighting", dayRate: 100, weekRate: 300, onWebsite, webSlug: slug } });
    const quiet = await mkProduct("Offer Quiet Spot", "ro-test-quiet"), busy = await mkProduct("Offer Busy Desk", "ro-test-busy"), hidden = await mkProduct("Offer Hidden", "ro-test-hidden", false);
    for (const p of [quiet, busy, hidden]) await db.rentalUnit.createMany({ data: [1, 2].map(n => ({ productId: p.id, barcode: `ROTEST${p.id}-${n}`, status: "available" })) });
    const y = new Date().getUTCFullYear() + 1;
    const from = `${y}-03-05`, to = `${y}-04-01`;
    // The desk is out on a confirmed hire for the whole 4 weeks
    await db.rentalHire.create({ data: { entityId: entity.id, number: `RO-TEST-${busy.id}`, title: "Busy", status: "confirmed", outDate: new Date(`${from}T00:00:00Z`), returnDate: new Date(`${to}T00:00:00Z`), vatRate: 20, lines: { create: [{ productId: busy.id, quantity: 2, dayRate: 100 }] } } });
    let r = await admin(S + "/offers", { method: "POST", body: JSON.stringify({ startsOn: from, endsOn: to }) });
    let j = await r.json();
    const id = j.offer?.id;
    ok(r.status === 201 && j.offer.status === "draft" && j.added === 1 && j.offer.items[0]?.productId === quiet.id && j.offer.items[0].pct === 40 && j.offer.items[0].quietDays === 28, "a new offer is a draft filled with the quiet kit at the suggested %, not busy or hidden kit");
    ok((await (await anon(`/api/rentals-web/kit?space=rentals-offers-test`)).json()).items.every(i => !i.offer), "a draft doesn't show on the website");
    r = await admin(`/api/rentals/offers/${id}`, { method: "PATCH", body: JSON.stringify({ items: [{ productId: quiet.id, pct: 40 }, { productId: busy.id, pct: null }], status: "approved" }) });
    ok(r.status === 400, "approving with an item that has no % (and no % for all) is refused");
    r = await admin(`/api/rentals/offers/${id}`, { method: "PATCH", body: JSON.stringify({ items: [{ productId: quiet.id, pct: 95 }] }) });
    ok(r.status === 400, "more than 90% off is refused");
    r = await admin(`/api/rentals/offers/${id}`, { method: "PATCH", body: JSON.stringify({ allPct: 20, items: [{ productId: quiet.id, pct: 40 }, { productId: busy.id, pct: null }], status: "approved" }) });
    j = await r.json();
    ok(r.status === 200 && j.offer.status === "approved" && j.offer.items.length === 2 && j.offer.allPct === 20, "kit added by hand, % for all, approved");
    ok((await anon(`/api/rentals/offers/${id}`, { method: "PATCH", body: "{}" })).status !== 200, "only staff can change an offer");

    // ── On the website ───────────────────────────────────────────────────────
    const feed = await (await anon(`/api/rentals-web/kit?space=rentals-offers-test`)).json();
    const fq = feed.items.find(i => i.slug === "ro-test-quiet"), fb = feed.items.find(i => i.slug === "ro-test-busy");
    ok(fq?.offer?.pct === 40 && fq.offer.to === to && fb?.offer?.pct === 20 && !feed.items.some(i => i.slug === "ro-test-hidden"), "the feed: each item's offer and its last day");
    ok(feed.offer?.count === 2 && feed.offer.maxPct === 40, "the feed: an offer band (how many, up to what %)");
    let av = await (await anon(`/api/rentals-web/availability?space=rentals-offers-test&from=${y}-03-08&to=${y}-03-10&items=ro-test-quiet`)).json();
    let a = (av.items ?? av)[0];
    ok(a?.offerPct === 40 && a.guide === 300 && a.offerGuide === 180, "dates within the offer: the guide price with 40% off");
    av = await (await anon(`/api/rentals-web/availability?space=rentals-offers-test&from=${y}-03-30&to=${y}-04-03&items=ro-test-quiet`)).json();
    a = (av.items ?? av)[0];
    ok(a && a.offerPct === null && a.offerGuide === null, "dates running past the offer: no offer price");
    const ip = `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    r = await anon("/api/rentals-web/request?space=rentals-offers-test", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip, origin: "https://production-solutions.group" },
      body: JSON.stringify({ from: `${y}-03-08`, to: `${y}-03-10`, items: [{ slug: "ro-test-quiet", quantity: 1 }], name: "Sam Example", email: "sam@example.test", startedAt: String(Date.now() - 60_000) }) });
    const req = await db.rentalHire.findFirst({ where: { entityId: entity.id, source: "website" }, include: { lines: true } });
    ok(r.status === 201 && req?.lines[0]?.discountPct === 40 && req.notes.includes("Offer Quiet Spot 40% off") && req.notes.includes("£180.00"), "a website request within the offer: the line at 40% off, the guide price with it");

    // ── In Hub quotes ────────────────────────────────────────────────────────
    j = await (await admin(`${S}/offers/prices?out=${y}-03-08&back=${y}-03-10`)).json();
    ok(j.pcts?.[quiet.id] === 40 && j.pcts?.[busy.id] === 20, "the quote builder gets the offer % for those dates");
    j = await (await admin(`${S}/offers/prices?out=${y}-02-01&back=${y}-02-03`)).json();
    ok(Object.keys(j.pcts ?? {}).length === 0, "…and none outside them");

    // ── Over by itself, back to draft, settings ──────────────────────────────
    await db.rentalOffer.update({ where: { id }, data: { endsOn: new Date(Date.now() - 2 * 86_400_000), startsOn: new Date(Date.now() - 20 * 86_400_000) } });
    ok((await (await anon(`/api/rentals-web/kit?space=rentals-offers-test`)).json()).items.every(i => !i.offer), "once its last day has gone it's off the website by itself");
    const list = await (await admin(S + "/offers")).json();
    ok(list.past?.some(o => o.id === id) && !list.current?.some(o => o.id === id), "…and listed under past offers");
    r = await admin(S + "/offers/settings", { method: "PUT", body: JSON.stringify({ quietPct: 15, veryQuietPct: 35, autoFill: false }) });
    ok(r.status === 200 && (await admin(S + "/offers").then(x => x.json())).settings.veryQuietPct === 35, "suggested discounts saved as a setting");
    r = await admin(S + "/offers", { method: "POST", body: JSON.stringify({ startsOn: from, endsOn: to }) });
    j = await r.json();
    ok(j.offer?.items?.length === 1 && j.offer.items[0].pct === 15, "the next fill uses the new setting (the spot is now pencilled on the website quote for 3 days: quiet, not empty)");
    ok((await admin(`/api/rentals/offers/${j.offer.id}`, { method: "DELETE" })).status === 200 && !(await db.rentalOffer.findUnique({ where: { id: j.offer.id } })), "an offer can be deleted");
  } finally {
    if (entity) {
      await db.rentalOffer.deleteMany({ where: { entityId: entity.id } });
      await db.rentalOfferSettings.deleteMany({ where: { entityId: entity.id } });
      await db.notification.deleteMany({ where: { title: { contains: "Website quote request from Sam Example" } } }).catch(() => null);
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.rentalUnit.deleteMany({ where: { product: { entityId: entity.id } } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(e => results.push(`FAIL  cleanup: ${e.message}`));
    }
  }
});
