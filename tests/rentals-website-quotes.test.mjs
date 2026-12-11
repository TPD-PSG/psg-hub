import { run } from "./lib.mjs";

// Rentals website, stage 3 (11 Dec 2026): a website basket is a quote to price. It's tagged, flagged
// when it's waited more than a working day, sent a final price with a link, and accepted by that link
// with no login: the hire is confirmed if the kit is free, else it stays a quote and the team is told.
// No real email: the local Hub has no mail set up, so nothing is sent.
export default () => run("rentals-website-quotes", async ({ db, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  let entity = null;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const W = await import("../lib/rentalsWebCore.ts");
    ok(W.pricingDue("2027-03-04T10:00:00Z").toISOString() === "2027-03-05T10:00:00.000Z", "in on a Thursday: price it by Friday, same time");
    ok(W.pricingDue("2027-03-05T16:30:00Z").toISOString() === "2027-03-08T16:30:00.000Z", "in on a Friday: by Monday (the weekend's skipped)");
    ok(W.pricingDue("2027-03-13T09:00:00Z").toISOString() === "2027-03-15T09:00:00.000Z", "in on a Saturday: by Monday");
    ok(W.pricingDue("2027-03-26T09:00:00Z").toISOString() === "2027-03-30T09:00:00.000Z", "in on Good Friday: by the Tuesday (Easter Monday skipped)");
    ok(W.pricingDue("2026-12-24T12:00:00Z").toISOString() === "2026-12-29T12:00:00.000Z", "Christmas Eve: Christmas and Boxing Day (bank holidays) are skipped");
    const req = { source: "website", status: "quote", quoteSentAt: null, requestedAt: "2027-03-04T10:00:00Z" };
    ok(W.needsPricing(req) && !W.needsPricing({ ...req, quoteSentAt: "2027-03-04T12:00:00Z" }) && !W.needsPricing({ ...req, source: null }) && !W.needsPricing({ ...req, status: "confirmed" }), "needs pricing: a website quote not sent yet");
    ok(!W.pricingOverdue(req, new Date("2027-03-05T09:59:00Z")) && W.pricingOverdue(req, new Date("2027-03-05T10:01:00Z")), "overdue once its working day is up");

    // ── Pricing and sending ──────────────────────────────────────────────────
    const admin = await login("test-admin@example.test");
    entity = await db.entity.create({ data: { name: "Rentals quotes test co", shortName: "RW", slug: "rentals-quotes-test", hasSpace: true, spaceKind: "rentals" } });
    const spot = await db.rentalProduct.create({ data: { entityId: entity.id, name: "Quote Spot", category: "Lighting", dayRate: 85, weekRate: 255, onWebsite: true, webSlug: "rw-test-spot" } });
    await db.rentalUnit.createMany({ data: [1, 2].map(n => ({ productId: spot.id, barcode: `RWTEST${spot.id}-${n}`, status: "available" })) });
    const y = new Date().getUTCFullYear() + 1;
    const mk = n => db.rentalHire.create({ data: { entityId: entity.id, number: `RW-TEST-${spot.id}-${n}`, title: `Website ${n}`, status: "quote", source: "website", requestedAt: new Date(), clientName: "Example Theatre Co", clientEmail: "sam@example.test",
      outDate: new Date(`${y}-05-03T00:00:00Z`), returnDate: new Date(`${y}-05-09T00:00:00Z`), vatRate: 20, lines: { create: [{ productId: spot.id, quantity: 2, dayRate: 85, weekRate: 255 }] } } });
    const h = await mk(1);
    const list = await (await admin(`/api/spaces/rentals-quotes-test/rentals`)).json();
    const row = (list.hires ?? []).find(x => x.id === h.id);
    ok(row?.source === "website" && row.requestedAt && row.quoteSentAt === null && "quoteToken" in row, "the hires list carries where it came from and whether it's been priced");
    let r = await anon(`/api/rentals/hires/${h.id}/final-price`, { method: "POST" });
    ok([401, 403, 307].includes(r.status), "only staff can send a final price");
    await db.rentalHireLine.updateMany({ where: { hireId: h.id }, data: { unitPrice: 200 } }); // the office's final price on the line
    r = await admin(`/api/rentals/hires/${h.id}/final-price`, { method: "POST", body: JSON.stringify({}) });
    const sent = await r.json();
    const after = await db.rentalHire.findUnique({ where: { id: h.id } });
    ok(r.status === 200 && after.quoteSentAt && /^[A-Za-z0-9_-]{20,64}$/.test(after.quoteToken ?? "") && sent.link?.endsWith(`/hire-quote/${after.quoteToken}`), "sending: kept as sent, with a link for the client");
    ok((await db.rentalQuoteVersion.count({ where: { hireId: h.id, sentAt: { not: null } } })) === 1, "the price sent is kept as quote version 1");
    ok(sent.emailed === null, "no email locally (nothing sent for real)");

    // ── The client's link ────────────────────────────────────────────────────
    const tok = after.quoteToken;
    r = await anon(`/api/hire-quote/${tok}`);
    let q = (await r.json()).quote;
    ok(r.status === 200 && q?.lines?.[0]?.amount === 400 && q.totals?.net === 400 && q.totals?.gross === 480 && q.canAccept === true, "the link shows the final price (2 × £200), no login");
    ok(!("notes" in q) && !JSON.stringify(q).includes("unitCost"), "the client never sees our notes or costs");
    ok((await anon(`/api/hire-quote/${"x".repeat(30)}`)).status === 404 && (await anon(`/api/hire-quote/short`)).status === 404, "a wrong link isn't found");
    await db.rentalHireLine.updateMany({ where: { hireId: h.id }, data: { unitPrice: 999 } }); // changed after sending
    q = (await (await anon(`/api/hire-quote/${tok}`)).json()).quote;
    ok(q.lines[0].amount === 400, "changes the team hasn't sent stay ours: the link shows what was sent");
    await db.rentalHireLine.updateMany({ where: { hireId: h.id }, data: { unitPrice: 200 } });
    const post = (t, body) => anon(`/api/hire-quote/${t}`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.1` }, body: JSON.stringify(body) });
    ok((await post(tok, { name: "", agree: true })).status === 400 && (await post(tok, { name: "Sam", agree: false })).status === 400, "accepting needs a name and the terms ticked");
    r = await post(tok, { name: "Sam Example", agree: true });
    const acc = await r.json();
    const conf = await db.rentalHire.findUnique({ where: { id: h.id } });
    ok(r.status === 200 && acc.confirmed === true && conf.status === "confirmed" && conf.acceptedBy === "Sam Example (by the quote link)" && conf.acceptedVersion === 1, "accepted with the kit free: confirmed straight away");
    ok((await post(tok, { name: "Sam Example", agree: true })).status === 409, "accepting twice is refused");
    ok((await db.notification.count({ where: { title: { contains: `accepted ${h.number}: it's confirmed` } } })) >= 1, "the rentals team is told it's booked");

    // Kit short: it stays a quote, marked accepted, and the team is told to sort it
    const h2 = await mk(2);
    await admin(`/api/rentals/hires/${h2.id}/final-price`, { method: "POST", body: JSON.stringify({ to: "other@example.test" }) });
    const t2 = (await db.rentalHire.findUnique({ where: { id: h2.id } })).quoteToken;
    r = await post(t2, { name: "Sam", agree: true });
    const s2 = await db.rentalHire.findUnique({ where: { id: h2.id } });
    ok(r.status === 200 && (await r.json()).confirmed === false && s2.status === "quote" && s2.acceptedAt, "kit already booked (by the first): stays a quote, marked accepted");
    ok((await db.notification.count({ where: { title: { contains: `accepted ${h2.number}: kit is short` } } })) >= 1, "…and the team is told to sort it");

    // A quote with no email, or nothing on it, can't be sent
    const h3 = await db.rentalHire.create({ data: { entityId: entity.id, number: `RW-TEST-${spot.id}-3`, title: "Empty", status: "quote", source: "website", outDate: new Date(`${y}-06-01T00:00:00Z`), returnDate: new Date(`${y}-06-02T00:00:00Z`), vatRate: 20 } });
    ok((await admin(`/api/rentals/hires/${h3.id}/final-price`, { method: "POST", body: JSON.stringify({}) })).status === 400, "no client email: asks for one");
    ok((await admin(`/api/rentals/hires/${h3.id}/final-price`, { method: "POST", body: JSON.stringify({ to: "a@example.test" }) })).status === 400, "nothing to price: says so");
  } finally {
    if (entity) {
      const ids = (await db.rentalHire.findMany({ where: { entityId: entity.id }, select: { id: true } })).map(x => x.id);
      await db.notification.deleteMany({ where: { title: { contains: "RW-TEST-" } } }).catch(() => null);
      await db.rentalQuoteVersion.deleteMany({ where: { hireId: { in: ids } } });
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.rentalUnit.deleteMany({ where: { product: { entityId: entity.id } } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(e => results.push(`FAIL  cleanup: ${e.message}`));
    }
  }
});
