import { run } from "./lib.mjs";
import { cleanRateCard, cleanPersonRates, rateFor, rulesLine, rentalRate, chargeLabel, ir35State, ir35ReviewDue, cleanIr35, readIr35Factors } from "../lib/crewPayCardCore.ts";
import { crewReminders } from "../lib/crewRemindCore.ts";

// Replacing TeamTrack, stage 4a (7 Dec 2026): the PSG rate card (day, half day, hour, overtime, minimum
// call), people's own rates over the role's, and IR35 for freelancers with a 12-month review. The rate
// card is put back as it was; own test people, removed at the end.
export default () => run("crew-rate-card", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── Rules ───────────────────────────────────────────────────────────────
  // Crew positions are paid by the hour, freelancer positions by the day (7 Dec 2026)
  let c = cleanRateCard([{ position: " Production  Carpenter ", dayRate: "£300", hourRate: "32.5", overtimeAfter: 10, overtimeRate: "45" }, { position: "", dayRate: "" }, { position: "Stage Crew", workerType: "crew", hourRate: 18, minHours: 4, dayRate: 999 }]);
  ok(!c.error && c.data.length === 2 && c.data[0].position === "Production Carpenter" && c.data[0].workerType === "freelancer" && c.data[0].dayRate === 300 && c.data[0].hourRate === null && c.data[0].overtimeAfter === null && c.data[0].halfDayRate === null, "a freelancer position: day and half day only (no hourly, no overtime)");
  ok(c.data[1].workerType === "crew" && c.data[1].hourRate === 18 && c.data[1].minHours === 4 && c.data[1].dayRate === 0, "a crew position: hourly and the minimum call only");
  ok(cleanRateCard([{ position: "Rigger", workerType: "crew", dayRate: 300 }]).error && cleanRateCard([{ position: "Rigger", workerType: "staff", dayRate: 300 }]).error, "crew need an hourly rate; only crew or freelancer");
  ok(cleanRateCard([{ position: "Rigger", workerType: "crew", hourRate: 20, minHours: 30 }]).error && cleanRateCard([{ position: "Rigger", workerType: "crew", hourRate: -1 }]).error && cleanRateCard([{ position: "Rigger" }]).error, "silly hours, negative rates and a missing day rate are refused");
  // Client charges (7 Dec 2026): one card for pay and charge; the charge set on its own terms
  ok(c.data[0].chargeRate === null && c.data[0].chargeUnit === null && c.data[0].onRateCard === true, "no charge given: none, shown on the rate card once there is one");
  const ch = cleanRateCard([
    { position: "LX Tech", workerType: "crew", hourRate: 18, minHours: 4, chargeRate: "£250", chargeUnit: "day", chargeHours: 10, chargeHalfDayRate: 140, clientNotes: " 10-hour  day ", onRateCard: false },
    { position: "Sound No.1", workerType: "crew", hourRate: 25, chargeRate: 38.5, chargeHours: 10 },
    { position: "Carpenter", dayRate: 300, chargeRate: 400, chargeUnit: "job", chargeHalfDayRate: 99 },
  ]);
  ok(!ch.error && ch.data[0].chargeUnit === "day" && ch.data[0].chargeRate === 250 && ch.data[0].chargeHalfDayRate === 140 && ch.data[0].clientNotes === "10-hour day" && ch.data[0].onRateCard === false, "hourly crew can be charged to the client by the day, with a half day and a note");
  ok(ch.data[1].chargeUnit === "hour" && ch.data[2].chargeUnit === "job" && ch.data[2].chargeHalfDayRate === null, "unsaid, crew are charged by the hour (freelancers by the day); a half day only by the day");
  ok(cleanRateCard([{ position: "X", dayRate: 1, chargeRate: -1 }]).error && cleanRateCard([{ position: "X", dayRate: 1, chargeRate: 5, chargeUnit: "week" }]).error && cleanRateCard([{ position: "X", dayRate: 1, chargeHours: 30 }]).error, "silly charges, units and hours are refused");
  ok(chargeLabel(ch.data[1]) === "£38.50 an hour (10 hours)" && chargeLabel(ch.data[2]) === "£400 for the job" && chargeLabel(c.data[0]) === null, "charges read as £38.50 an hour (10 hours), £400 for the job");
  const rr = ch.data.map((x, i) => rentalRate({ ...x, id: i + 1 }));
  ok(rr[0].unit === "day" && rr[0].payRate === 180 && rr[0].chargeRate === 250 && rr[0].notes === "10-hour day" && !rr[0].onRateCard, "for quotes: crew charged by the day are paid the hourly rate × the usual hours (10 × £18)");
  ok(rr[1].unit === "hour" && rr[1].payRate === 25 && rr[1].hours === 10 && rr[2].unit === "job" && rr[2].payRate === 300, "…by the hour at the hourly rate; a freelancer by the job at the day rate");
  ok(rentalRate({ ...ch.data[0], chargeHours: 2, id: 9 }).payRate === 72 && rentalRate({ ...ch.data[0], chargeHours: null, id: 9 }).payRate === null, "…at least the minimum call (4 × £18), and unknown without usual hours");
  ok(rulesLine(c.data[1]) === "minimum 4 paid hours" && rulesLine(c.data[0]) === "", "the rules read as a line");
  const p = cleanPersonRates([{ position: "", dayRate: 350 }, { position: "Stage Crew", hourRate: 25 }]);
  ok(!p.error && p.data[0].position === null && p.data.length === 2 && p.data[1].dayRate === 0, "someone's own rates: one for any role, and per role (crew: just an hourly rate)");
  ok(cleanPersonRates([{ dayRate: 1 }, { position: " ", dayRate: 2 }]).error && cleanPersonRates([{ position: "Rigger", dayRate: 1 }, { position: "rigger", dayRate: 2 }]).error && cleanPersonRates([{ position: "Rigger", notes: "x" }]).error, "each once, and with a rate");
  let r = rateFor("stage crew", p.data, c.data);
  ok(r.source === "person" && r.workerType === "crew" && r.hourRate === 25 && r.minHours === 4, "their own rate for the role comes first; the role's minimum call still applies");
  r = rateFor("Production Carpenter", p.data, c.data);
  ok(r.source === "person" && r.dayRate === 350 && r.workerType === "freelancer", "then their own any-role rate");
  r = rateFor("Stage Crew", [], c.data);
  ok(r.source === "role" && r.hourRate === 18 && r.workerType === "crew", "then the card");
  ok(rateFor("Lighting Designer", [], c.data) === null && rateFor("", [], []) === null, "nothing applies: no rate");

  const t = new Date("2026-12-07T09:00:00Z");
  ok(ir35State(null, null, t) === "needs" && ir35State("outside", null, t) === "needs" && ir35State("toString", new Date("2026-06-01"), t) === "needs", "not assessed needs doing");
  ok(ir35State("outside", new Date("2026-06-01"), t) === "current" && ir35State("outside", new Date("2025-12-20"), t) === "due" && ir35State("inside", new Date("2025-01-01"), t) === "due", "a review is due 30 days before the 12 months are up, and after");
  ok(ir35ReviewDue(new Date("2024-02-29")).toISOString().slice(0, 10) === "2025-02-28", "12 months on (the month's last day if shorter)");
  ok("error" in cleanIr35({ status: "outside" }, t) && "error" in cleanIr35({ status: "maybe", reviewedAt: "2026-12-01" }, t) && "error" in cleanIr35({ status: "outside", reviewedAt: "2027-01-01" }, t), "a status needs a real past date");
  const ir = cleanIr35({ status: "outside", reviewedAt: "2026-12-01", factors: { substitution: "yes", control: "no", risk: "maybe", nonsense: "yes" }, notes: " CEST: outside " }, t);
  ok(!("error" in ir) && ir.data.factors.substitution === "yes" && ir.data.factors.control === "no" && !("risk" in ir.data.factors) && !("nonsense" in ir.data.factors) && ir.data.notes === "CEST: outside", "only real factors and answers are kept");
  ok(!("error" in cleanIr35({ status: "", reviewedAt: "2026-12-01" }, t)) && cleanIr35({ status: "" }, t).data.reviewedAt === null && Object.keys(readIr35Factors("nope")).length === 0, "clearing it, and broken saved factors read as none");
  const rem = crewReminders([{ crewId: 1, crewName: "A", what: "IR35 review", expiresAt: new Date("2027-01-06T00:00:00Z"), ref: "ir35-1-2026-01-06", review: true }], t, false);
  ok(rem.length === 1 && rem[0].title === "A: IR35 review due in 30 days" && rem[0].body.includes("Rates and IR35") && rem[0].link.endsWith("r=30"), "IR35 reviews are reminded like expiries, worded as due");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const before = await db.crewPayRate.findMany({ orderBy: { sortOrder: "asc" } });
  const memberPerms = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const made = [];
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), cl = await login(client.email);
    ok((await f("/api/crew-pay-rates?all=1")).status === 403 && (await cl("/api/crew-pay-rates/ir35/export")).status === 403, "freelancers and clients see no rates or IR35");

    r = await send(a, "/api/crew-pay-rates", "PUT", { rates: [{ position: "ZZ Card Carpenter", workerType: "freelancer", dayRate: 300, halfDayRate: 170 }, { position: "ZZ Card Crew", workerType: "crew", hourRate: 18, minHours: 4 }] });
    let d = await json(r);
    ok(r.status === 200 && d.rates[0].workerType === "freelancer" && d.rates[0].halfDayRate === 170 && d.rates[1].workerType === "crew" && d.rates[1].hourRate === 18 && d.rates[1].minHours === 4, "an admin saves crew and freelancer positions");
    ok((await send(a, "/api/crew-pay-rates", "PUT", { rates: [{ position: "ZZ Card Crew", workerType: "crew" }] })).status === 400, "a crew position without an hourly rate is refused");
    r = await send(a, "/api/crew-pay-rates", "PUT", { rates: [{ position: "ZZ Card Carpenter", workerType: "freelancer", dayRate: 300, halfDayRate: 170, chargeRate: 420, chargeHalfDayRate: 240, clientNotes: "12-hour day" }, { position: "ZZ Card Crew", workerType: "crew", hourRate: 18, minHours: 4, chargeRate: 32, chargeHours: 10, onRateCard: false }] });
    d = await json(r);
    ok(r.status === 200 && d.rates[0].chargeUnit === "day" && d.rates[0].chargeRate === 420 && d.rates[0].chargeHalfDayRate === 240 && d.rates[0].clientNotes === "12-hour day" && d.rates[1].chargeUnit === "hour" && d.rates[1].chargeHours === 10 && d.rates[1].onRateCard === false, "client charges save with the card");
    const upBefore = await db.setting.findUnique({ where: { key: "crewOvernightUplift" } });
    ok((await send(m, "/api/crew-pay-rates", "PUT", { uplift: 3 })).status === 403 && (await send(a, "/api/crew-pay-rates", "PUT", { uplift: -2 })).status === 400, "the uplift: staff who can't edit rates can't; it can't be negative");
    const up = await json(await send(a, "/api/crew-pay-rates", "PUT", { uplift: "2.5" }));
    ok(up.uplift === 2.5 && (await json(await a("/api/crew-pay-rates?all=1"))).uplift === 2.5, "an admin sets the overnight uplift");
    if (upBefore) await db.setting.update({ where: { key: "crewOvernightUplift" }, data: { value: upBefore.value } }); else await db.setting.deleteMany({ where: { key: "crewOvernightUplift" } });
    // Safe working (stage 5b): the settings, then put back
    const safeBefore = await db.setting.findUnique({ where: { key: "crewSafeWorking" } });
    let sw = await json(await a("/api/crew-pay-rates?all=1"));
    ok(sw.safe?.maxDay === (safeBefore ? sw.safe.maxDay : 14) && typeof sw.safe.breakMinutes === "number", "the page has the safe-working settings (14 hours, 11, an hour's break after 5 unless set)");
    ok((await send(m, "/api/crew-pay-rates", "PUT", { safe: { maxDay: 13, minRest: 11, breakAfter: 5, breakMinutes: 60 } })).status === 403 && (await send(a, "/api/crew-pay-rates", "PUT", { safe: { maxDay: 30, minRest: 11, breakAfter: 5, breakMinutes: 60 } })).status === 400, "only those who change rates; nothing silly");
    sw = await json(await send(a, "/api/crew-pay-rates", "PUT", { safe: { maxDay: "13", minRest: 12, breakAfter: 6, breakMinutes: 30 } }));
    ok(sw.safe?.maxDay === 13 && sw.safe.minRest === 12 && sw.safe.breakMinutes === 30 && (await json(await a("/api/crew-pay-rates?all=1"))).safe.breakAfter === 6, "an admin changes them");
    if (safeBefore) await db.setting.update({ where: { key: "crewSafeWorking" }, data: { value: safeBefore.value } }); else await db.setting.deleteMany({ where: { key: "crewSafeWorking" } });
    ok((await send(m, "/api/crew-pay-rates", "PUT", { rates: [] })).status === 403, "staff who can't edit production settings can't change it");

    const fr = await db.crew.create({ data: { name: "ZZ Card Freelancer", discipline: "Carpenter", workerType: "freelancer", isFreelance: true, email: "crew-rate-card@example.test" } });
    const cr = await db.crew.create({ data: { name: "ZZ Card Crew Member", discipline: "Stage Crew", workerType: "crew", isFreelance: false } });
    made.push(fr.id, cr.id);
    const P = `/api/crew-pay-rates/people/${fr.id}`;
    ok((await m(P)).status === 200 && (await f(P)).status === 403, "PSG staff see someone's own rates; freelancers don't");
    ok((await send(m, P, "PUT", { rates: [{ dayRate: 1 }] })).status === 403, "only those who change the card change own rates");
    r = await send(a, P, "PUT", { rates: [{ position: "", dayRate: 320 }, { position: "ZZ Card Crew", dayRate: 200, hourRate: 24, notes: "agreed for the tour" }] });
    d = await json(r);
    ok(r.status === 200 && d.rates.length === 2 && d.rates[0].position === null && d.rates[1].hourRate === 24 && d.rates[0].setBy, "an admin sets their own rates, with who set them");
    r = await send(a, P, "PUT", { rates: [{ position: "ZZ Card Crew", dayRate: 210 }] });
    ok((await json(r)).rates.length === 1 && (await db.crewPersonRate.count({ where: { crewId: fr.id } })) === 1, "rates left off are removed");

    const I = `/api/crew-pay-rates/ir35/${fr.id}`;
    ok((await json(await a(I))).ir35?.state === "needs" && (await json(await a(`/api/crew-pay-rates/ir35/${cr.id}`))).ir35 === null, "a freelancer starts not assessed; crew have no IR35");
    ok((await send(a, `/api/crew-pay-rates/ir35/${cr.id}`, "PUT", { status: "outside", reviewedAt: "2026-12-01" })).status === 400, "IR35 can't be set on crew");
    ok((await send(m, I, "PUT", { status: "outside", reviewedAt: "2026-12-01" })).status === 403, "nor by staff who can't change rates");
    const assessed = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    r = await send(a, I, "PUT", { status: "outside", reviewedAt: assessed, factors: { substitution: "yes", equipment: "yes", control: "no" }, notes: "CEST says outside" });
    d = await json(r);
    ok(r.status === 200 && d.ir35.state === "current" && d.ir35.factors.equipment === "yes" && d.ir35.by && d.ir35.reviewDue > assessed, "an admin records the assessment and its factors");

    d = await json(await m("/api/crew-pay-rates?all=1"));
    ok(d.ir35.some(x => x.id === fr.id && x.state === "current") && !d.ir35.some(x => x.id === cr.id) && d.ownRates.some(x => x.crewId === fr.id && x.dayRate === 210) && typeof d.mileRate === "number", "the Rates page lists IR35 for freelancers only, own rates and mileage");
    r = await m("/api/crew-pay-rates/ir35/export");
    const csv = await r.text();
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").includes("text/csv") && csv.includes("ZZ Card Freelancer") && csv.includes("Outside IR35") && csv.includes("They bring their own tools and kit") && !csv.includes("ZZ Card Crew Member"), "the accountant's CSV has each freelancer and the factors");

    ok((await a("/crew/rates")).status === 200, "the Rates and IR35 page opens");
  } finally {
    await db.crew.deleteMany({ where: { id: { in: made } } }).catch(() => {});
    await db.crewPayRate.deleteMany({}).catch(() => {});
    for (const { id: _id, createdAt: _c, updatedAt: _u, ...x } of before) await db.crewPayRate.create({ data: x }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } }).catch(() => {});
  }
});
