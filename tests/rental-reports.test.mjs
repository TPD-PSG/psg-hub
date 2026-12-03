import { run } from "./lib.mjs";

// Rentals & Crew reports (3 Dec 2026): kit use, revenue, margin and crew over a period. A hire counts
// in the month its kit goes out; confirmed, out and returned hires are revenue, quotes are pipeline.
export default () => run("rental-reports", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const m = await login(member.email), f = await login(free.email), c = await login(client.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  const crewIds = [];
  try {
    // ── The sums ─────────────────────────────────────────────────────────────
    const { rentalReports, daysWithin, payOf, tableCsv } = { ...(await import("../lib/rentalReports.ts")), ...(await import("../lib/reportCsv.ts")) };
    ok(daysWithin("2099-01-30", "2099-02-02", "2099-02-01", "2099-02-28") === 2 && daysWithin("2099-01-01", "2099-01-05", "2099-02-01", "2099-02-28") === 0, "days inside the period count both ends; none outside");
    ok(payOf({ payRate: 20, payUnit: "hour", hours: 10 }) === 200 && payOf({ payRate: 180, payUnit: "day", hours: null }) === 180, "hourly pay is rate × hours");
    const hire = (o) => ({ chargeDays: null, discountPct: null, vatRate: 20, clientName: null, lines: [], charges: [], sections: [], subHires: [], ...o });
    const R = rentalReports({
      from: "2099-01-01", to: "2099-12-31",
      products: [{ id: 1, name: "Spot", category: "Lighting", replacementCost: 1000, owned: 2 }, { id: 2, name: "Desk", category: "Sound", replacementCost: 500, owned: 1 }],
      hires: [
        hire({ id: 11, number: "H-1", title: "Gala", status: "confirmed", clientName: "Acme", outDate: "2099-03-01", returnDate: "2099-03-03",
          lines: [{ productId: 1, quantity: 2, dayRate: 100, weekRate: null, unitPrice: null, discountPct: null, sectionId: null }],
          charges: [{ quantity: 1, unitPrice: 100, unitCost: 40, sectionId: null, crewJobId: null }, { quantity: 1, unitPrice: 300, unitCost: 200, sectionId: null, crewJobId: 5 }],
          subHires: [{ productId: null, quantity: 1, cost: 50, sectionId: null }] }),
        hire({ id: 12, number: "H-2", title: "Maybe", status: "quote", clientName: "Acme", outDate: "2099-04-10", returnDate: "2099-04-10", lines: [{ productId: 1, quantity: 1, dayRate: 100, weekRate: null, unitPrice: null, discountPct: null, sectionId: null }] }),
        hire({ id: 13, number: "H-3", title: "Off", status: "cancelled", outDate: "2099-03-05", returnDate: "2099-03-06", lines: [{ productId: 1, quantity: 1, dayRate: 100, weekRate: null, unitPrice: null, discountPct: null, sectionId: null }] }),
        hire({ id: 14, number: "H-4", title: "New year", status: "returned", clientName: "Bee", outDate: "2098-12-30", returnDate: "2099-01-02", lines: [{ productId: 1, quantity: 1, dayRate: 100, weekRate: null, unitPrice: null, discountPct: null, sectionId: null }] }),
        hire({ id: 15, number: "H-5", title: "Discounted", status: "returned", clientName: "Bee", outDate: "2099-03-20", returnDate: "2099-03-20", discountPct: 10, lines: [{ productId: 1, quantity: 1, dayRate: 100, weekRate: null, unitPrice: null, discountPct: null, sectionId: null }] }),
      ],
      repairs: [{ hireId: 11, productId: 1, cost: 30, createdAt: "2099-03-05" }, { hireId: null, productId: 2, cost: 25, createdAt: "2098-06-01" }],
      bookings: [{ crewId: 7, crewName: "Sam", hireId: 11, date: "2099-03-01", payRate: 20, payUnit: "hour", hours: 10, chargeRate: 300 }, { crewId: 7, crewName: "Sam", hireId: 11, date: "2098-03-01", payRate: 20, payUnit: "hour", hours: 10, chargeRate: 300 }],
    });
    // H-1: kit 2 × £100 × 3 days = 600, delivery 100, crew 300 → 1000; costs 40 + 200 + sub-hire 50 + repair 30 = 320. H-5: £100 less 10% = 90.
    ok(R.summary.hires === 2 && R.summary.net === 1090 && R.summary.cost === 320 && R.summary.margin === 770, "revenue and margin count confirmed, out and returned hires going out in the period");
    ok(R.summary.pipeline === 100 && R.summary.quotes === 1, "quotes are pipeline, apart from revenue");
    ok(!R.hires.some(h => h.number === "H-3") && !R.hires.some(h => h.number === "H-4"), "cancelled hires, and hires going out before the period, aren't counted");
    const mar = R.byMonth.find(x => x.month === "2099-03");
    ok(R.byMonth.length === 12 && mar.net === 1090 && mar.hires === 2 && R.byMonth.find(x => x.month === "2099-04").pipeline === 100 && R.byMonth.find(x => x.month === "2099-01").net === 0, "by month: every month of the period, by out date");
    ok(R.byClient[0].client === "Acme" && R.byClient[0].net === 1000 && R.byClient[0].margin === 680 && R.byClient[1].client === "Bee" && R.byClient[1].net === 90, "by client, biggest first");
    const cat = Object.fromEntries(R.byCategory.map(x => [x.category, x.net]));
    ok(cat.Lighting === 690 && cat.Crew === 300 && cat["Other charges"] === 100, "by category: kit by its category (after discounts), crew and other charges apart");
    const h1 = R.hires.find(h => h.number === "H-1");
    ok(h1.charges === 240 && h1.subHires === 50 && h1.repairs === 30 && h1.margin === 680 && h1.marginPct === 68, "each hire's margin: charge and crew costs, sub-hires and repairs");
    const spot = R.kit.find(k => k.productId === 1), desk = R.kit.find(k => k.productId === 2);
    // Spot: H-1 2 × 3 days, H-4 1 × 2 days inside the year, H-5 1 day = 9 unit-days of 2 × 365
    ok(spot.unitDays === 9 && spot.use === 1.2 && spot.revenue === 690 && spot.returnPct === 34.5 && spot.repairs === 30, "kit use: unit-days booked against owned, revenue, repairs and revenue against value");
    ok(desk.idle && desk.unitDays === 0 && desk.repairs === 0 && R.summary.idle === 1, "kit never out is flagged; repairs outside the period don't count");
    ok(R.crew.length === 1 && R.crew[0].jobs === 1 && R.crew[0].pay === 200 && R.crew[0].charged === 300 && R.crew[0].margin === 100, "crew: jobs in the period, pay and what was charged");
    if (tableCsv) {
      const csv = tableCsv({ title: "x", columns: [{ label: "Client" }, { label: "Net" }], rows: [["=cmd()", 10], ['Say "hi", ok', 2.5]] });
      ok(csv.includes("'=cmd()") && csv.includes('"Say ""hi"", ok"') && csv.split("\r\n").length === 3, "CSV: text quoted, formulas can't run");
    }

    // ── The page's data ──────────────────────────────────────────────────────
    entity = await db.entity.create({ data: { name: "Rental reports co", shortName: "RRP", slug: "rental-reports", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rental-reports/rentals";
    const lamp = await json(await send(m, `${S}/products`, "POST", { name: "Report lamp", category: "Lighting", dayRate: 100, replacementCost: 400, barcodes: "RPT-1\nRPT-2" }));
    const h = await json(await send(m, `${S}/hires`, "POST", { title: "Report gala", clientName: "Report Client (test)", outDate: "2099-05-01", returnDate: "2099-05-02", lines: [{ productId: lamp.id, quantity: 2 }], charges: [{ description: "Van", quantity: 1, unitPrice: 50, unitCost: 20 }] }));
    await send(m, `/api/rentals/hires/${h.id}`, "PATCH", { status: "confirmed" });
    await send(m, `${S}/hires`, "POST", { title: "Report quote", outDate: "2099-06-01", returnDate: "2099-06-01", lines: [{ productId: lamp.id, quantity: 1 }] });
    const job = await json(await send(m, "/api/crew-jobs", "POST", { hireId: h.id, role: "Report tech", date: "2099-05-01", places: 1, payRate: 150, chargeRate: 220 }));
    const crew = await db.crew.create({ data: { name: "Report Crew", discipline: "Lighting" } });
    crewIds.push(crew.id);
    await db.crewOffer.create({ data: { jobId: job.id, crewId: crew.id, token: `rr-${Date.now()}`, status: "booked" } });

    const Q = `${S}/reports?from=2099-01-01&to=2099-12-31`;
    ok((await f(Q)).status === 403 && (await c(Q)).status === 403, "freelancers and client logins can't see reports");
    ok((await m(`${S}/reports?from=2099-12-31&to=2099-01-01`)).status === 400 && (await m(`${S}/reports?from=nope`)).status === 400 && (await m(`${S}/reports?from=2090-01-01&to=2099-01-01`)).status === 400, "the period is checked (order, dates, up to 3 years)");
    const r = await m(Q);
    const rep = await json(r);
    // 2 × £100 × 2 days + £50 van = £450; costs £20
    ok(r.status === 200 && rep.summary.net === 450 && rep.summary.cost === 20 && rep.summary.pipeline === 100 && rep.byMonth.find(x => x.month === "2099-05").net === 450, "the report reads the space's hires");
    ok(rep.kit.find(k => k.productId === lamp.id)?.unitDays === 4 && rep.kit.find(k => k.productId === lamp.id).owned === 2, "kit use comes from the hires' kit");
    ok(rep.crew.length === 1 && rep.crew[0].name === "Report Crew" && rep.crew[0].pay === 150 && rep.crew[0].charged === 220, "crew booked on its hires show");
    const def = await json(await m(`${S}/reports`));
    ok(def.byMonth.length === 12, "with no dates it's the last 12 months");
  } finally {
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.rentalProduct.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
