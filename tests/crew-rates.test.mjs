import { run } from "./lib.mjs";
import { crewRateFields, jobFromRate, rateLabel, forRateCard } from "../lib/crewRates.ts";

// Crew rates (Rentals & Crew, 28 Nov 2026): each role's usual pay and client charge in a rentals
// space. Picking one fills in a hire's crew job; the charge can go on the rate card, never the pay.
export default () => run("crew-rates", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null, other = null, acme = null;
  const made = [];
  let r;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    ok("error" in crewRateFields({}, true), "a rate needs a role");
    ok("error" in crewRateFields({ role: "Tech", unit: "week" }, true), "a rate is by the day, hour or job");
    ok("error" in crewRateFields({ role: "Tech", payRate: -5 }, true), "pay can't be negative");
    ok("error" in crewRateFields({ role: "Tech", hours: 30 }, true), "hours are 0 to 24");
    const f = crewRateFields({ role: "  Lighting   technician ", payRate: "180.456", chargeRate: "", notes: " 10-hour day " }, true);
    ok(f.data?.role === "Lighting technician" && f.data.payRate === 180.46 && f.data.chargeRate === null && f.data.unit === "day" && f.data.notes === "10-hour day", "fields are tidied: spaces, pennies, blanks, by the day unless said");
    ok(rateLabel(250, "day") === "£250 a day" && rateLabel(32.5, "hour", 10) === "£32.50 an hour (10 hours)" && rateLabel(400, "job") === "£400 for the job" && rateLabel(null, "day") === null, "rates read as £250 a day, £32.50 an hour (10 hours), £400 for the job");
    const day = jobFromRate({ role: "Stagehand", unit: "day", hours: null, payRate: 150, chargeRate: 210 });
    ok(day.role === "Stagehand" && day.payRate === 150 && day.payUnit === "day" && day.hours === null && day.chargeRate === 210, "a day rate fills the job's pay and charge as they are");
    const hourly = { role: "Sound No.1", unit: "hour", hours: 10, payRate: 25, chargeRate: 38.5 };
    ok(jobFromRate(hourly).chargeRate === 385 && jobFromRate(hourly).hours === 10, "by the hour, the job's charge is the hourly charge × the usual hours (10 × £38.50 = £385)");
    ok(jobFromRate(hourly, 8).chargeRate === 308 && jobFromRate(hourly, 8).payRate === 25, "…or × the job's own hours, with pay staying hourly");
    ok(jobFromRate({ ...hourly, hours: null }).chargeRate === null, "…and left blank until the hours are known");
    const card = forRateCard([
      { id: 1, role: "A", unit: "day", hours: null, payRate: 1, chargeRate: 2, notes: null, onRateCard: true, archived: false },
      { id: 2, role: "B", unit: "day", hours: null, payRate: 1, chargeRate: 2, notes: null, onRateCard: false, archived: false },
      { id: 3, role: "C", unit: "day", hours: null, payRate: 1, chargeRate: null, notes: null, onRateCard: true, archived: false },
      { id: 4, role: "D", unit: "day", hours: null, payRate: 1, chargeRate: 2, notes: null, onRateCard: true, archived: true },
    ]);
    ok(card.length === 1 && card[0].role === "A" && !("payRate" in card[0]), "the rate card shows only roles marked for it, with a charge, in use, and never the pay");

    // ── From the one crew rate card (7 Dec 2026) ─────────────────────────────
    entity = await db.entity.create({ data: { name: "Crew rates co", slug: "crew-rates", hasSpace: true, spaceKind: "rentals", sortOrder: -100 } });
    other = await db.entity.create({ data: { name: "Crew rates workshop", slug: "crew-rates-ws", hasSpace: true, spaceKind: "workshop" } });
    const m = await login(member.email), fr = await login(free.email);
    const R = `/api/spaces/${entity.slug}/rentals/crew-rates`;
    const pos = (position, data) => db.crewPayRate.create({ data: { position, key: position.toLowerCase(), dayRate: 0, sortOrder: 9000, ...data } });
    const lxRow = await pos("ZZ Rates Lighting technician", { workerType: "freelancer", dayRate: 180, chargeUnit: "day", chargeRate: 260, clientNotes: "10-hour day" });
    await pos("ZZ Rates Sound No.1", { workerType: "crew", hourRate: 25, chargeUnit: "hour", chargeRate: 38.5, chargeHours: 10, onRateCard: false, sortOrder: 9001 });
    await pos("ZZ Rates Stagehand", { workerType: "crew", hourRate: 14, minHours: 4, sortOrder: 9002 });
    made.push(...["zz rates lighting technician", "zz rates sound no.1", "zz rates stagehand"]);
    ok((await fr(R)).status === 403, "a freelancer can't see crew rates");
    ok((await send(m, `/api/spaces/${other.slug}/rentals/crew-rates`, "POST", { role: "Tech" })).status === 404, "a workshop space has no crew rates");
    ok((await send(m, R, "POST", { role: "Tech", payRate: 1 })).status === 410 && (await send(m, `/api/rentals/crew-rates/${lxRow.id}`, "PATCH", { chargeRate: 1 })).status === 410 && (await send(m, `/api/rentals/crew-rates/${lxRow.id}`, "DELETE")).status === 410, "rates aren't added or changed in the space any more (Rates and IR35 does it)");
    let list = (await json(await m(R))).rates.filter(x => x.role.startsWith("ZZ Rates"));
    const [lx, snd, stage] = list;
    ok(list.length === 3 && lx.unit === "day" && lx.payRate === 180 && lx.chargeRate === 260 && lx.notes === "10-hour day", "the space lists the card: a freelancer charged £260 a day, paid £180");
    ok(snd.unit === "hour" && snd.hours === 10 && snd.payRate === 25 && snd.chargeRate === 38.5 && !snd.onRateCard, "…hourly crew charged by the hour, kept off the client rate card");
    ok(stage.chargeRate === null && stage.unit === "hour", "…and a position with no charge yet");
    const crewPage = await json(await m(`/api/spaces/${entity.slug}/rentals/crew`));
    ok(crewPage.rates.some(x => x.role === "ZZ Rates Stagehand"), "the space's Crew page has them too");

    // ── Picking on a hire ────────────────────────────────────────────────────
    const hire = await db.rentalHire.create({ data: { entityId: entity.id, number: "H-2099-888", title: "Rates gala", outDate: new Date("2099-07-01"), returnDate: new Date("2099-07-02"), status: "confirmed", clientName: "Lowry" } });
    r = await m(`/api/rentals/hires/${hire.id}/crew-rates`);
    const onHire = (await json(r)).rates.filter(x => x.role.startsWith("ZZ Rates"));
    ok(r.status === 200 && onHire.length === 3, "a hire's crew job can pick from the card");
    ok((await fr(`/api/rentals/hires/${hire.id}/crew-rates`)).status === 403, "…staff only");
    const filled = jobFromRate(onHire[0]);
    r = await send(m, "/api/crew-jobs", "POST", { hireId: hire.id, date: "2099-07-01", ...filled });
    const job = await json(r);
    ok(r.status === 201 && job.role === "ZZ Rates Lighting technician" && job.payRate === 180 && job.chargeRate === 260, "a crew job filled in from the card");
    ok(jobFromRate(onHire[1]).chargeRate === 385, "…by the hour, the charge × the usual hours (10 × £38.50)");
    await db.crewPayRate.update({ where: { id: lxRow.id }, data: { chargeRate: 999 } });
    ok((await db.crewJob.findUnique({ where: { id: job.id } })).chargeRate === 260, "changing the card later doesn't change the job");
    await db.crewPayRate.update({ where: { id: lxRow.id }, data: { chargeRate: 260 } });

    // ── The client rate card ─────────────────────────────────────────────────
    acme = await db.client.create({ data: { name: "Crew rates client (test)", type: "corporate" } });
    await db.user.update({ where: { id: client.id }, data: { clientId: acme.id } });
    const c = await login(client.email);
    r = await c(`/api/rate-card?companyId=${entity.id}`);
    const rc = (await json(r)).crew.filter(x => x.role.startsWith("ZZ Rates"));
    ok(r.status === 200 && rc.length === 1 && rc[0].role === "ZZ Rates Lighting technician" && rc[0].chargeRate === 260 && rc[0].notes === "10-hour day", "clients see the lighting technician's charge on the rate card (not the hidden or uncharged ones)");
    ok(!JSON.stringify(rc).includes("180") && !JSON.stringify(rc).includes("payRate"), "…and never what crew are paid");
    ok((await c(R)).status === 403, "a client can't see crew rates");
  } finally {
    await db.user.update({ where: { id: client.id }, data: { clientId: null } }).catch(() => {});
    for (const e of [entity, other]) if (e) { await db.rentalHire.deleteMany({ where: { entityId: e.id } }); await db.entity.delete({ where: { id: e.id } }).catch(() => {}); }
    await db.crewPayRate.deleteMany({ where: { key: { in: made } } }).catch(() => {});
    if (acme) await db.client.delete({ where: { id: acme.id } }).catch(() => {});
  }
});
