import { run } from "./lib.mjs";

// PSG Rentals & Crew, stage 2: prices on hires (day and week rates, our own price, discounts,
// other charges, VAT), the quote fields, and flagging the hire to Finance to invoice.
export default () => run("rentals-pricing", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const L = await import("../lib/rentals.ts");
    ok(L.rateFor(3, 85, null) === 255, "3 days at £85 a day is £255");
    ok(L.rateFor(7, 85, 255) === 255 && L.rateFor(9, 85, 255) === 425 && L.rateFor(13, 85, 255) === 510, "a week costs the week rate; leftover days cost day rates, never more than another week");
    ok(L.linePrice({ quantity: 2, dayRate: 85, unitPrice: 100, discountPct: 10 }, 5).amount === 180, "our own price per unit replaces the rates, then the line's discount comes off");
    ok(L.chargedDays({ chargeDays: 2, outDate: "2027-01-01", returnDate: "2027-01-05" }) === 2 && L.chargedDays({ chargeDays: null, outDate: "2027-01-01", returnDate: "2027-01-05" }) === 5, "days charged: as set, else every day away");
    const t = L.hireTotals({ outDate: "2027-03-01", returnDate: "2027-03-03", discountPct: 10, vatRate: 20, lines: [{ quantity: 4, dayRate: 85 }, { quantity: 10, dayRate: 2, discountPct: 50 }], charges: [{ quantity: 1, unitPrice: 150 }] });
    ok(t.kit === 1050 && t.hireDiscount === 105 && t.net === 1095 && t.vat === 219 && t.gross === 1314, "totals: kit after line discounts, hire discount off the kit only, charges, then VAT");
    // Week rate or day rate, as Flex shows it (6 Dec 2026)
    const wk = { quantity: 1, dayRate: 5, weekRate: 24 };
    let lp = L.linePrice(wk, 3, { basis: "week" });
    ok(lp.each === 24 && lp.charge.basis === "week" && lp.charge.rate === 24 && lp.charge.units === 1, "on the week rate, 3 days is one week at the week rate");
    ok(L.linePrice(wk, 9, { basis: "week" }).each === 48 && L.linePrice(wk, 9, { basis: "week", weeks: 1 }).each === 24, "9 days is 2 weeks, unless the hire says how many weeks");
    lp = L.linePrice(wk, 3, { basis: "day" });
    ok(lp.each === 15 && lp.charge.basis === "day" && lp.charge.units === 3, "on the day rate, 3 days is 3 × the day rate");
    ok(L.linePrice({ ...wk, rateBasis: "day" }, 3, { basis: "week" }).each === 15, "a line can be charged by the day on a week-rate hire");
    lp = L.linePrice({ quantity: 1, dayRate: 2, weekRate: null }, 3, { basis: "week" });
    ok(lp.each === 6 && lp.charge.basis === "day", "a line with no week rate falls back to its day rate");
    lp = L.linePrice({ quantity: 1, dayRate: null, weekRate: 30 }, 3, { basis: "day" });
    ok(lp.each === 30 && lp.charge.basis === "week", "a line with no day rate falls back to its week rate");
    ok(L.linePrice(wk, 9).each === L.rateFor(9, 5, 24) && L.linePrice(wk, 9).charge.basis === "mixed", "hires from before keep the older rule (full weeks, then days)");
    ok(L.linePrice({ ...wk, unitPrice: 10 }, 9, { basis: "week" }).charge.basis === "own", "our own price still wins");
    ok(L.chargeText(L.linePrice(wk, 3, { basis: "week" }).charge, n => `£${n.toFixed(2)}`) === "Week rate £24.00 × 1 wk" && L.chargeText(L.linePrice(wk, 3, { basis: "day" }).charge, n => `£${n.toFixed(2)}`) === "Day rate £5.00 × 3 days", "the line reads like Flex: rate × weeks or days");
    ok(L.weeksFor(1) === 1 && L.weeksFor(7) === 1 && L.weeksFor(8) === 2 && L.weeksFor(0) === 1, "weeks charged: days ÷ 7 rounded up, at least one");
    const ev = L.hireTotals({ rateBasis: "week", outDate: "2027-03-01", returnDate: "2027-03-20", vatRate: 0, sections: [{ id: 1, name: "A", outDate: "2027-03-01", returnDate: "2027-03-03" }, { id: 2, name: "B", chargeWeeks: 4 }],
      lines: [{ ...wk, sectionId: 1 }, { ...wk, sectionId: 2 }, { ...wk }], charges: [] });
    ok(ev.weeks === 3 && ev.priced[0].each === 24 && ev.priced[1].each === 96 && ev.priced[2].each === 72, "sections: their own dates in whole weeks, or weeks as set, else the hire's");
    const iss = new Date("2027-01-10T00:00:00Z"), out = new Date("2027-02-01T00:00:00Z");
    ok(L.invoiceDue("30 days", iss, out).toISOString().startsWith("2027-02-09") && L.invoiceDue("In advance", iss, out).toISOString().startsWith("2027-02-01") && L.invoiceDue(null, iss, out).toISOString().startsWith("2027-01-10"),
      "invoice due: '30 days' after issue, 'In advance' by the day it goes out, else on receipt");

    // ── On a hire ────────────────────────────────────────────────────────────
    entity = await db.entity.create({ data: { name: "Rentals pricing co", shortName: "RP", slug: "rentals-price", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-price/rentals";
    const mega = await json(await send(m, `${S}/products`, "POST", { name: "MegaPointe", category: "Lighting", dayRate: 85, weekRate: 255, count: 6 }));
    const cable = await json(await send(m, `${S}/products`, "POST", { name: "Cable", category: "Cable", dayRate: 2, count: 20 }));
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2027-04-01", returnDate: "2027-04-02", discountPct: 150 })).status === 400, "a discount over 100% is refused");
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2027-04-01", returnDate: "2027-04-02", charges: [{ quantity: 1, unitPrice: 50 }] })).status === 400, "a charge needs a description");
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2027-04-01", returnDate: "2027-04-02", delivery: "drone" })).status === 400, "delivery is collection or delivery");
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2027-04-01", returnDate: "2027-04-02", lines: [{ productId: mega.id, quantity: 1, discountPct: 101 }] })).status === 400, "a line's discount is 0 to 100%");
    let r = await send(m, `${S}/hires`, "POST", {
      title: "Lowry gala", clientName: "The Lowry", clientEmail: "events@lowry.example", outDate: "2027-04-01", returnDate: "2027-04-09",
      chargeDays: 8, rateBasis: null, discountPct: 10, vatRate: 20, paymentTerms: "30 days", customerPo: "PO-778", delivery: "delivery", deliveryTo: "Pier 8, Salford", validUntil: "2027-03-15", terms: "Damage charged at replacement cost.",
      lines: [{ productId: mega.id, quantity: 4 }, { productId: cable.id, quantity: 10, unitPrice: 5 }],
      charges: [{ description: "Delivery and collection", quantity: 1, unitPrice: 180 }],
    });
    const gala = await json(r);
    ok(r.status === 201 && gala.lines[0].weekRate === 255 && gala.charges.length === 1 && gala.customerPo === "PO-778", "a hire keeps its pricing, quote fields and charges; lines copy the week rate too");
    // 8 days: MegaPointe = 255 + min(85, 255) = 340 each × 4 = 1360; cable £5 × 10 = 50; kit 1410; 10% off = 141; + 180 → 1449
    ok(gala.totals.days === 8 && gala.totals.kit === 1410 && gala.totals.hireDiscount === 141 && gala.totals.net === 1449 && gala.totals.gross === 1738.8, `the hire's totals come back with it (net £${gala.totals.net})`);
    let list = await json(await m(S));
    ok(list.hires.find(h => h.id === gala.id)?.net === 1449, "the hire list carries each hire's value");
    // A deal price (17 Dec 2026): the whole hire for a set price before VAT, the difference shown as "deal"
    ok((await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { dealPrice: -5 })).status === 400, "a deal price can't be below £0");
    let dg = await json(await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { dealPrice: 1200 }));
    ok(dg.dealPrice === 1200 && dg.totals.net === 1200 && dg.totals.listNet === 1449 && dg.totals.deal === -249 && dg.totals.gross === 1440, `a deal price replaces the worked-out total (net £${dg.totals.net}, deal £${dg.totals.deal})`);
    ok((await json(await m(S))).hires.find(h => h.id === gala.id)?.net === 1200, "the hire list shows the deal price");
    dg = await json(await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { dealPrice: "" }));
    ok(dg.dealPrice === null && dg.totals.net === 1449 && dg.totals.deal === 0, "clearing it goes back to the worked-out price");
    // New hires charge by the week rate; weeks charged can be set
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2027-04-01", returnDate: "2027-04-02", rateBasis: "month" })).status === 400, "charging is by the week or the day");
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2027-04-01", returnDate: "2027-04-02", lines: [{ productId: mega.id, quantity: 1, rateBasis: "hour" }] })).status === 400, "and so is a line's");
    r = await send(m, `${S}/hires`, "POST", { title: "Week hire", outDate: "2027-05-01", returnDate: "2027-05-10", lines: [{ productId: mega.id, quantity: 2 }, { productId: cable.id, quantity: 10, rateBasis: "day" }] });
    let wh = await json(r);
    // 10 days → 2 weeks × £255 × 2 = 1020; cable £2 × 10 days × 10 = 200
    ok(r.status === 201 && wh.rateBasis === "week" && wh.totals.weeks === 2 && wh.totals.kit === 1220 && wh.lines[1].rateBasis === "day", `a new hire charges by the week rate, a line by the day if asked (kit £${wh.totals.kit})`);
    wh = await json(await send(m, `/api/rentals/hires/${wh.id}`, "PATCH", { chargeWeeks: 1 }));
    ok(wh.chargeWeeks === 1 && wh.totals.kit === 710, "weeks charged can be set on the hire");
    wh = await json(await send(m, `/api/rentals/hires/${wh.id}`, "PATCH", { rateBasis: "day" }));
    ok(wh.totals.kit === 1900, "and the hire can switch to the day rate");
    const dupe = await json(await send(m, `/api/rentals/hires/${wh.id}/duplicate`, "POST", { title: "Copy", outDate: "2027-06-01" }));
    const dupeHire = dupe.id ? await db.rentalHire.findUnique({ where: { id: dupe.id }, include: { lines: { orderBy: { sortOrder: "asc" } } } }) : null;
    ok(dupeHire?.rateBasis === "day" && dupeHire?.chargeWeeks === 1 && dupeHire?.lines[1].rateBasis === "day", "a copy keeps how it's charged");
    const pdfT = L.hireTotals({ ...wh, rateBasis: "week" });
    ok(L.chargedFor(pdfT.priced[0]) === "1 week at £255.00/week" && L.chargedFor(pdfT.priced[1]) === "10 days at £2.00/day" && L.chargedFor({ charge: { basis: "mixed", rate: null, units: 9 }, days: 9 }) === "9 days", "the PDF says what each line is charged for");
    r = await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { quoteSent: true });
    ok(!!(await json(r)).quoteSentAt, "a quote is marked as sent");

    // Invoicing is a flag to Finance now (3 Dec 2026): see tests/finance-flags.test.mjs
    await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { status: "confirmed" });
    ok((await send(f, `/api/rentals/hires/${gala.id}/flags`, "POST", { kind: "invoice" })).status === 403, "a freelancer can't flag a hire to invoice");
    let r2 = await send(m, `/api/rentals/hires/${gala.id}/flags`, "POST", { kind: "invoice" });
    const flag = await json(r2);
    ok(r2.status === 201 && flag.party === "The Lowry" && flag.netAmount === 1449 && flag.vatAmount === 289.8, "flagging it to invoice carries the hire's total and VAT");
    // After it's back: a damage charge can still be added to a returned hire, but not more kit
    await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { status: "quote" });
    await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { status: "confirmed" });
    await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { status: "returned" });
    r = await send(m, `/api/rentals/hires/${gala.id}`, "PATCH", { charges: [{ description: "Damaged lens", quantity: 1, unitPrice: 320 }] });
    ok(r.status === 200 && (await json(r)).charges[0].description === "Damaged lens", "a damage charge goes on a returned hire");
  } finally {
    if (entity) {
      await db.notification.deleteMany({ where: { kind: "finance_flag", title: { contains: "The Lowry" } } });
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(() => {});
    }
  }
});
