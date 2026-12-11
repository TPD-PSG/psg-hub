import { run } from "./lib.mjs";

// Crew expenses sheet (11 Dec 2026): postcode areas by each place ("Home (SW19) to York (YO1)"), from
// their home postcode, the booking's venue or typed on the claim; Shift typed on each claim; no
// "+ 2.5% recharge" line. Made-up people (example.test) and venue, all removed at the end.
export default () => run("crew-expenses-postcodes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const json = r => r.json().catch(() => ({}));
  const C = await import("../lib/crewExpensesCore.ts");
  const S = await import("../lib/crewExpenseSheet.ts");

  ok(C.outwardCode("sw19 1aa") === "SW19" && C.outwardCode("SW191AA") === "SW19" && C.outwardCode("yo1") === "YO1" && C.outwardCode("EC1A 1BB") === "EC1A" && C.outwardCode("nonsense") === null && C.outwardCode(null) === null, "the first part of a postcode is found, with or without the space");
  ok(C.readPostcode(" sw19 1aa ") === "SW19 1AA" && C.readPostcode("yo24") === "YO24" && C.readPostcode("") === "" && C.readPostcode("hello") === null, "a typed postcode is tidied, or refused");
  const ctx = { home: "SW19 1AA", venues: [{ name: "ZZ Theatre Royal", city: "York", postcode: "YO1 7HD" }] };
  ok(C.placeCode("Home", null, ctx) === "SW19" && C.placeCode("York", null, ctx) === "YO1" && C.placeCode("ZZ Theatre Royal", null, ctx) === "YO1", "Home is their home postcode; the booking's venue by its town or name");
  ok(C.placeCode("Leeds", null, ctx) === null && C.placeCode("York", "YO24 1AB", ctx) === "YO24" && C.placeCode("Home (NG7)", null, ctx) === null, "…nothing for a place that isn't either; a typed one wins; one already written in isn't doubled");
  ok(C.postcodeInText("Flat 2, 10 High St, Motherwell ml1 5jh") === "ML1 5JH" && C.postcodeInText("no postcode here") === null, "a postcode is found in a supplier card's address");
  ok(C.homePostcodeOf({ homePostcode: "SW19 1AA", supplier: { address: "Leeds LS1 4AP" } }).postcode === "SW19 1AA" && C.homePostcodeOf({ homePostcode: null, supplier: { address: "Leeds LS1 4AP" } }).from === "supplier" && C.homePostcodeOf({}).postcode === null, "home postcode: the crew profile's first, else the supplier card's address");
  ok(S.mileageNote({ kind: "mileage", fromPlace: "Home", toPlace: "York", fromCode: "SW19", toCode: "YO1", miles: 199, returnTrip: false, crew: "x", shift: null, amount: 1, status: "approved" }) === "Home (SW19) to York (YO1) (199 Miles/way)", "the sheet reads Home (SW19) to York (YO1)");
  const pdfSrc = await import("fs").then(f => f.readFileSync(new URL("../lib/crewExpenseSheetPdf.ts", import.meta.url), "utf8"));
  ok(!pdfSrc.includes("% recharge`"), "the PDF no longer has the \"Total … + 2.5% recharge\" line");

  const tag = Math.random().toString(36).slice(2, 8);
  const made = {};
  try {
    const a = await login(admin.email);
    const venue = await db.venue.create({ data: { name: `ZZ Theatre Royal ${tag}`, type: "theatre", city: "York", postcode: "YO1 7HD" } });
    made.venue = venue.id;
    // the office sets the home postcode in the crew directory
    const r0 = await a("/api/crew", { method: "POST", body: JSON.stringify({ name: `ZZ Pc Person ${tag}`, discipline: "Lighting", email: `pc-${tag}@example.test`, homePostcode: "sw19 1aa" }) });
    const crew = await json(r0);
    made.crew = crew.id;
    ok(r0.ok && (await db.crew.findUnique({ where: { id: crew.id } }))?.homePostcode === "SW19 1AA", "the crew directory saves a home postcode");
    const plan = await db.crewPlan.create({ data: { name: `ZZ Pc booking ${tag}`, status: "confirmed", venueId: venue.id } });
    made.plan = plan.id;
    const pick = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "r1", crewId: crew.id, status: "confirmed", token: `zzpc${tag}`.padEnd(24, "z") } });
    const e = await db.crewExpense.create({ data: { crewId: crew.id, pickId: pick.id, kind: "mileage", description: "Home to York", fromPlace: "Home", toPlace: "York", miles: 199, mileRate: 0.55, amount: 89.55, status: "approved", source: "invoice" } });
    const find = async () => (await json(await a("/api/crew-expenses?show=all"))).groups?.flatMap(g => g.items).find(x => x.id === e.id);
    let c = await find();
    ok((c?.fromCode === "SW19" && c.toCode === "YO1"), "the claim shows Home (SW19) to York (YO1): their home postcode and the booking's venue");
    let r = await a(`/api/crew-expenses/${e.id}`, { method: "PATCH", body: JSON.stringify({ shift: "Load in" }) });
    ok(r.ok && (await json(r)).shift === "Load in", "Shift is typed on the claim");
    r = await a(`/api/crew-expenses/${e.id}`, { method: "PATCH", body: JSON.stringify({ toPostcode: "yo24 1ab" }) });
    ok(r.ok && (await json(r)).toCode === "YO24", "a postcode typed on the claim is used instead");
    r = await a(`/api/crew-expenses/${e.id}`, { method: "PATCH", body: JSON.stringify({ fromPostcode: "nowhere" }) });
    ok(r.status === 400, "…and one that isn't a postcode is refused");
  } finally {
    if (made.crew) await db.crewExpense.deleteMany({ where: { crewId: made.crew } }).catch(() => {});
    if (made.plan) await db.crewPlan.deleteMany({ where: { id: made.plan } }).catch(() => {});
    if (made.crew) await db.crew.deleteMany({ where: { id: made.crew } }).catch(() => {});
    if (made.venue) await db.venue.deleteMany({ where: { id: made.venue } }).catch(() => {});
  }
});
