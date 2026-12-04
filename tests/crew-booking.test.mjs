import { run, BASE } from "./lib.mjs";
import { cleanBooking, cleanPayRates, payRateFor, bookedLabel } from "../lib/crewBooking.ts";

// Crew booking, part 1 (5 Dec 2026): standard pay rates by position, and how each person on a
// production's crew list is booked (via PSG, via a named company, or direct with the producer).
export default () => run("crew-booking", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(cleanBooking({}).bookedVia === "psg" && cleanBooking({}).viaCompany === null, "with nothing said, they're booked via PSG");
  ok("error" in cleanBooking({ bookedVia: "company" }) && "error" in cleanBooking({ bookedVia: "company", viaCompany: "  " }), "a company booking needs the company's name");
  ok(cleanBooking({ bookedVia: "company", viaCompany: " Stage  Crew Ltd " }).viaCompany === "Stage Crew Ltd", "the company's name is tidied");
  ok(cleanBooking({ bookedVia: "direct", viaCompany: "Ignored Ltd" }).viaCompany === null && "error" in cleanBooking({ bookedVia: "agency" }), "direct needs no company; an unknown route is refused");
  let pr = cleanPayRates([{ position: " Production  Carpenter ", dayRate: "£300" }, { position: "", dayRate: "" }, { position: "Rigger", dayRate: 310.555, notes: " 10-hour day " }]);
  ok(!pr.error && pr.data.length === 2 && pr.data[0].position === "Production Carpenter" && pr.data[0].dayRate === 300 && pr.data[1].dayRate === 310.56 && pr.data[1].notes === "10-hour day", "pay rates are tidied; blank lines are dropped");
  ok(cleanPayRates([{ position: "Rigger", dayRate: 300 }, { position: "rigger", dayRate: 310 }]).error && cleanPayRates([{ position: "Rigger", dayRate: "" }]).error && cleanPayRates([{ position: "Rigger", dayRate: -1 }]).error && cleanPayRates([{ position: "", dayRate: 300 }]).error, "each position once, with a day rate of 0 or more");
  ok(payRateFor("production carpenter", pr.data) === 300 && payRateFor(" PRODUCTION   CARPENTER ", pr.data) === 300 && payRateFor("Production Electrician", pr.data) === null && payRateFor("", pr.data) === null, "a position's pay is found by name, ignoring case and spaces");
  ok(bookedLabel("psg") === "Via PSG" && bookedLabel("company", "Stage Crew Ltd") === "Via Stage Crew Ltd" && bookedLabel("direct") === "Direct" && bookedLabel(undefined) === "Via PSG", "labels for the crew list");

  // ── On the Hub ─────────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  const memberPerms = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const m = await login(member.email), f = await login(free.email), cl = await login(client.email), a = await login(admin.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const before = await db.crewPayRate.findMany({ orderBy: { sortOrder: "asc" } });
  let prod = null;
  const crewIds = [];
  try {
    // Pay rates: PSG staff see them; admins (and staff who can edit production settings) change them
    ok((await f("/api/crew-pay-rates")).status === 403 && (await cl("/api/crew-pay-rates")).status === 403, "freelancers and clients can't see pay rates");
    ok([401, 307].includes((await fetch(BASE + "/api/crew-pay-rates", { redirect: "manual" })).status), "nor can anyone signed out");
    let g = await json(await m("/api/crew-pay-rates"));
    ok(Array.isArray(g.rates) && g.canEdit === false, "staff see them, but can't change them without the tick");
    ok((await send(m, "/api/crew-pay-rates", "PUT", { rates: [] })).status === 403, "so their change is refused");
    ok((await send(a, "/api/crew-pay-rates", "PUT", { rates: [{ position: "ZZ Carpenter", dayRate: 1 }, { position: "zz carpenter", dayRate: 2 }] })).status === 400, "a position twice is refused");
    let r = await send(a, "/api/crew-pay-rates", "PUT", { rates: [{ position: "ZZ Carpenter", dayRate: "300" }, { position: "ZZ Rigger", dayRate: 310, notes: "10-hour day" }] });
    g = await json(r);
    ok(r.status === 200 && g.rates.length === 2 && g.rates[0].position === "ZZ Carpenter" && g.rates[1].notes === "10-hour day", "an admin saves the list, in order");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions"], allProductions: false, editProductions: true }) } });
    const m2 = await login(member.email);
    r = await send(m2, "/api/crew-pay-rates", "PUT", { rates: [{ position: "ZZ Rigger", dayRate: 320 }] });
    g = await json(r);
    ok(r.status === 200 && g.rates.length === 1 && g.rates[0].dayRate === 320 && (await db.crewPayRate.count({ where: { key: "zz carpenter" } })) === 0, "staff who can edit production settings change it; positions left off are removed");

    // How someone is booked on a production's crew list
    prod = await db.production.create({ data: { name: "Crew booking test show", type: "play", status: "planning" } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    const ann = await db.crew.create({ data: { name: "Ann Carpenter", discipline: "Carpenter", email: "ann.booking@example.test" } });
    crewIds.push(ann.id);
    ok((await send(m, `/api/productions/${prod.id}/crew`, "POST", { crewId: ann.id, bookedVia: "company" })).status === 400, "booked via a company needs the company");
    r = await send(m, `/api/productions/${prod.id}/crew`, "POST", { crewId: ann.id, role: "Production Carpenter", bookedVia: "company", viaCompany: "Stage Crew Ltd", dayRate: "250" });
    const pc = await json(r);
    ok(r.status === 201 && pc.bookedVia === "company" && pc.viaCompany === "Stage Crew Ltd", "someone booked through another company");
    r = await send(m, `/api/production-crew/${pc.id}`, "PUT", { role: "Production Carpenter", dayRate: "260" });
    let row = await db.productionCrew.findUnique({ where: { id: pc.id } });
    ok(r.status === 200 && row.bookedVia === "company" && row.viaCompany === "Stage Crew Ltd" && row.dayRate === 260, "an edit that doesn't say keeps how they're booked");
    await send(m, `/api/production-crew/${pc.id}`, "PUT", { role: "Production Carpenter", bookedVia: "direct", viaCompany: "Stage Crew Ltd" });
    row = await db.productionCrew.findUnique({ where: { id: pc.id } });
    ok(row.bookedVia === "direct" && row.viaCompany === null, "changed to direct with the producer");
    r = await send(m, `/api/productions/${prod.id}/crew`, "POST", { crewId: ann.id, role: "Day two" });
    ok(r.status === 201 && (await json(r)).bookedVia === "psg", "anyone added without saying is via PSG");
    ok((await send(f, `/api/production-crew/${pc.id}`, "PUT", { bookedVia: "psg" })).status >= 400, "a freelancer can't change a booking");
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
    await db.crewPayRate.deleteMany({});
    for (const x of before) await db.crewPayRate.create({ data: { position: x.position, key: x.key, dayRate: x.dayRate, notes: x.notes, sortOrder: x.sortOrder } });
    if (prod) await db.production.delete({ where: { id: prod.id } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
