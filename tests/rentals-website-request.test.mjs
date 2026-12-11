import { run } from "./lib.mjs";

// Rentals website, stage 2 (11 Dec 2026): a basket sent from the website's quote page arrives in the
// Hub as a quote, marked From the website, with the kit at its rates and the visitor's details in notes.
export default () => run("rentals-website-request", async ({ db, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const post = (body, origin = "https://production-solutions.group") => anon("/api/rentals-web/request?space=rentals-req-test", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip, ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });
  let entity = null;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const W = await import("../lib/rentalsWebCore.ts");
    const today = new Date("2027-01-10T09:00:00Z");
    const base = { from: "2027-03-01", to: "2027-03-03", items: [{ slug: "a", quantity: 2 }], name: "Sam Example", email: "Sam@Example.test" };
    let p = W.parseBasket(base, today);
    ok(p.ok && p.ok.email === "sam@example.test" && p.ok.delivery === "collect" && p.ok.deliveryTo === null, "a basket: email tidied, collect by default");
    ok(W.parseBasket({ ...base, from: "2027-01-01" }, today).field === "dates" && W.parseBasket({ ...base, to: "2027-02-01" }, today).field === "dates", "dates in the past or back before out are refused");
    ok(W.parseBasket({ ...base, items: [{ slug: "a", quantity: 0 }] }, today).field === "items" && W.parseBasket({ ...base, items: [] }, today).field === "items", "a quantity of 0, or nothing asked for, is refused");
    ok(W.parseBasket({ ...base, items: [], notes: "A PA for 200 people" }, today).ok, "no kit but a note is fine");
    ok(W.parseBasket({ ...base, items: [{ slug: "a", quantity: 1 }, { slug: "a", quantity: 2 }] }, today).ok.items[0].quantity === 3, "the same item twice is added together");
    ok(W.parseBasket({ ...base, email: "nope" }, today).field === "email" && W.parseBasket({ ...base, name: " " }, today).field === "name", "name and a real email are needed");
    ok(W.parseBasket({ ...base, delivery: "timed" }, today).field === "deliveryTo", "delivery needs an address");
    ok(W.basketTitle({ show: "Hamlet", venue: "The Lowry", company: null, name: "Sam" }) === "Hamlet · The Lowry" && W.basketTitle({ show: null, venue: null, company: "Acme", name: "Sam" }) === "Website request: Acme", "the quote's title");

    // ── Sending a basket ─────────────────────────────────────────────────────
    entity = await db.entity.create({ data: { name: "Rentals request test co", shortName: "RQ", slug: "rentals-req-test", hasSpace: true, spaceKind: "rentals" } });
    const spot = await db.rentalProduct.create({ data: { entityId: entity.id, name: "Req Spot", category: "Lighting", dayRate: 85, weekRate: 255, onWebsite: true, webSlug: "rq-test-spot" } });
    const hidden = await db.rentalProduct.create({ data: { entityId: entity.id, name: "Req Hidden", category: "Lighting", dayRate: 10, onWebsite: false, webSlug: "rq-test-hidden" } });
    const y = new Date().getUTCFullYear() + 1;
    const good = { from: `${y}-05-03`, to: `${y}-05-11`, items: [{ slug: "rq-test-spot", quantity: 2 }], name: "Sam Example", email: "sam@example.test", phone: "07000 000000", company: "Example Theatre Co",
      show: "Test Show", venue: "Test Venue", delivery: "timed", deliveryTo: "Stage door, Test Venue", notes: "Need it by 9am", offersOptIn: true, startedAt: String(Date.now() - 60_000) };
    ok((await post(good, "https://evil.example")).status === 403, "only the website's own addresses may send");
    ok((await post({ ...good, items: [{ slug: "rq-test-hidden", quantity: 1 }] })).status === 409, "kit not on the website is refused");
    ok((await post({ ...good, email: "x" })).status === 400, "a bad basket gets the reason");
    let r = await post({ ...good, website: "spam" });
    ok(r.status === 201 && (await db.rentalHire.count({ where: { entityId: entity.id } })) === 0, "a bot is told it worked, but nothing is kept");
    r = await post(good);
    const d = await r.json();
    ok(r.status === 201 && /^R-\d{2}-\d+$/.test(d.number ?? ""), "a basket is taken and given a quote number");
    const h = await db.rentalHire.findFirst({ where: { entityId: entity.id }, include: { lines: true } });
    ok(h && h.status === "quote" && h.source === "website" && h.requestedAt && h.offersOptIn === true && h.contactPhone === "07000 000000", "it's a requested quote, From the website, with the phone and the offers tick");
    ok(h?.title === "Test Show · Test Venue" && h?.clientName === "Example Theatre Co" && h?.clientEmail === "sam@example.test" && h?.delivery === "delivery" && h?.deliveryTo === "Stage door, Test Venue", "title, client, email and delivery carried over");
    ok(h?.lines.length === 1 && h.lines[0].productId === spot.id && h.lines[0].quantity === 2 && h.lines[0].dayRate === 85 && h.lines[0].weekRate === 255 && h.rateBasis === null, "kit at its rates, priced like the website's guide");
    ok(h?.notes?.includes("Guide price shown on the website: £850.00 ex VAT for 9 days") && h.notes.includes("Need it by 9am") && h.notes.includes("Ticked: send me the Friday offers"), "notes: who, the guide price, the delivery and their notes");
    const L = await import("../lib/rentals.ts");
    const t = L.hireTotals({ ...h, vatRate: 0, charges: [] });
    ok(t.kit === 850, "the hire's own price matches the website's guide price");
    r = await post({ ...good, source: "friday_email", show: null, venue: null });
    const h2 = await db.rentalHire.findFirst({ where: { entityId: entity.id, source: "friday_email" } });
    ok(r.status === 201 && h2?.title === "Website request: Example Theatre Co" && h2.notes.includes("(Friday offers email)"), "from the Friday email: marked so");
    void hidden;
  } finally {
    if (entity) {
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(e => results.push(`FAIL  cleanup: ${e.message}`));
    }
  }
});
