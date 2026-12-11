import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7h (10 Dec 2026): a crew booking's info pack from the phone, as the website's.
// The phone reads the pack, changes what to wear and the notes, and sends the PDF it made to ticked booked
// people. The test crew have no email or Hub login, so nobody is emailed or notified: sending only logs it
// and moves them to Sheet sent. Stage 7n: the booked person's own pack, as their shift opens it.
// Own test data (example.test, ZZ names), removed at the end.
export default () => run("app-crew-pack", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10); };

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["adm", "fre"].map(x => `app-cp-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], entity: null, crew: [], hotels: [] };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const adm = await user(emails[0], `ZZ CP Adm ${tag}`, "admin"), fre = await user(emails[1], `ZZ CP Fre ${tag}`, "freelancer");
    made.users.push(adm.id, fre.id);
    // Its own made-up address for the sign-in limit (30 per 15 minutes per address)
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const a = await phone(emails[0], "571361"), f = await phone(emails[1], "571362");

    // A booking with two people on it: a confirmed crew quote, then picks (no one is told)
    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-cp-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = rentals.id;
    const role = `ZZ Rigger ${tag}`;
    const lancer = await db.crew.create({ data: { name: `ZZ Lancer ${tag}`, discipline: role, workerType: "freelancer", worksFor: "psg" } });
    const hand = await db.crew.create({ data: { name: `ZZ Hand ${tag}`, discipline: role, workerType: "crew", worksFor: "psg" } });
    made.crew.push(lancer.id, hand.id);
    const q = await json(await a(`/api/spaces/${rentals.slug}/rentals/hires`, { title: `ZZ Arena ${tag}`, kind: "crew", outDate: iso(30), returnDate: iso(31), vatRate: 20, clientName: `ZZ Client ${tag}` }));
    const line = date => ({ crewRole: role, crewPeople: 2, crewDays: 1, crewDate: date, crewStart: "08:00", crewEnd: "18:00", crewUnit: null, crewDayUnits: 1, crewActivity: "Load in", unitPrice: 250, unitCost: null });
    await a(`/api/rentals/hires/${q.id}`, { outDate: iso(30), returnDate: iso(31), charges: [line(iso(30)), line(iso(31))] }, "PATCH");
    const bookingId = (await json(await a(`/api/rentals/hires/${q.id}`, { status: "confirmed" }, "PATCH"))).bookingId;
    const plan = await json(await a(`/api/crew/plans/${bookingId}`));
    const roleId = plan.plan?.content?.roles?.find(x => x.role === role)?.id;
    await a(`/api/crew/plans/${bookingId}/people`, { roleId, crewId: lancer.id, confirmClash: true });
    const picks = (await json(await a(`/api/crew/plans/${bookingId}/people`, { roleId, crewId: hand.id, confirmClash: true }))).picks ?? [];
    const pickOf = crewId => picks.find(k => k.crewId === crewId)?.id;
    ok(Number.isInteger(bookingId) && pickOf(lancer.id) && pickOf(hand.id), "a booking with two people picked");

    const path = `/api/crew/plans/${bookingId}/pack`;
    // The pack before anyone's booked: the schedule, nobody listed yet
    let r = await a(path), g = await json(r);
    ok(r.status === 200 && g.title?.endsWith(`ZZ Arena ${tag}`) && g.days?.length === 2 && g.days[0].shifts?.[0]?.count === 2 && g.crew?.length === 0 && g.cancelled === false, "the pack has the schedule, and nobody's listed until they're booked");

    // What to wear and notes, saved from the phone
    r = await a(`/api/crew/plans/${bookingId}`, { wear: "Blacks, steel toe caps", notes: "Stage door on ZZ Street" }, "PUT");
    g = await json(await a(path));
    ok(r.status === 200 && g.wear === "Blacks, steel toe caps" && g.notes === "Stage door on ZZ Street", "what to wear and the notes are saved and show in the pack");

    // One person confirmed (set here, so nobody is told), one still a pencil; the confirmed one has a hotel
    await db.crewPlanPick.update({ where: { id: pickOf(hand.id) }, data: { status: "confirmed", hotel: "booked", hotelNote: "ZZ Hotel, 2 nights" } });
    await db.crewPlanPick.update({ where: { id: pickOf(lancer.id) }, data: { status: "pencil" } });
    g = await json(await a(path));
    ok(g.crew?.length === 1 && g.crew[0].name === `ZZ Hand ${tag}` && g.crew[0].role === role, "only booked people are in the crew list");
    ok(g.days?.[0]?.shifts?.[0]?.people?.join() === `ZZ Hand ${tag}`, "…and in the schedule, with the place still to confirm");
    ok(g.hotels?.length === 1 && g.hotels[0].note === "ZZ Hotel, 2 nights", "hotels we've booked are in the pack");

    // Sending: the PDF the phone made goes with it
    const pdf = Buffer.from(`%PDF-1.4\n% ZZ test pack ${"x".repeat(200)}\n%%EOF\n`).toString("base64");
    r = await a(path, { pickIds: [], pdf });
    ok(r.status === 400 && /Tick/.test((await json(r)).error ?? ""), "nobody ticked is refused");
    r = await a(path, { pickIds: [pickOf(hand.id)], pdf: Buffer.from("not a pdf at all, just some words ".repeat(5)).toString("base64") });
    ok(r.status === 400, "something that isn't a PDF is refused");
    ok(await db.crewPlanPick.count({ where: { id: pickOf(hand.id), status: "confirmed" } }) === 1, "a refused send changes nothing");
    r = await a(path, { pickIds: [pickOf(hand.id), pickOf(lancer.id)], pdf });
    g = await json(r);
    ok(r.status === 200 && g.sent?.length === 1 && g.sent[0].id === pickOf(hand.id) && g.sent[0].channel === "none", "sent to the booked person (no email or login, so nobody was actually reached)");
    ok(g.skipped?.join() === `ZZ Lancer ${tag}`, "the pencil isn't sent it, by name");
    ok(g.picks?.find(k => k.id === pickOf(hand.id))?.status === "sheet_sent", "the booked person moves to Sheet sent, and the phone gets the new list back");
    const log = await db.crewPlanMessage.findMany({ where: { planId: bookingId } });
    ok(log.length === 1 && log[0].kind === "sheet" && log[0].pickId === pickOf(hand.id) && log[0].channel === "none", "it's logged in the sent log");

    // Who can
    ok(![200, 201].includes((await f(path)).status), "a freelancer can't see a booking's pack");
    ok(![200, 201].includes((await f(path, { pickIds: [pickOf(hand.id)], pdf })).status), "…nor send it");
    ok(![200, 201].includes((await f(`/api/crew/plans/${bookingId}`, { wear: "Anything" }, "PUT")).status) && (await db.crewPlan.findUnique({ where: { id: bookingId } }))?.wear === "Blacks, steel toe caps", "…nor change what to wear");
    ok((await a(`/api/crew/plans/999999999/pack`)).status === 404, "no such booking");

    // Stage 7n: a booked person's shift opens the same pack on the phone, from their own link (no rates)
    const tokOf = async id => (await db.crewPlanPick.findUnique({ where: { id }, select: { token: true } }))?.token;
    const own = await fetch(`${BASE}/api/crew-booking/${await tokOf(pickOf(hand.id))}/pack`), og = await json(own);
    ok(own.status === 200 && og.title?.endsWith(`ZZ Arena ${tag}`) && og.crew?.length === 1 && og.hotels?.length === 1, "the booked person gets the pack from their own link");
    ok(!/unitPrice|unitCost|rate|@example\.test/i.test(JSON.stringify(og)), "…with no rates, costs or emails");
    ok((await fetch(`${BASE}/api/crew-booking/${await tokOf(pickOf(lancer.id))}/pack`)).status === 404, "a pencil doesn't get it yet");
    ok((await fetch(`${BASE}/api/crew-booking/${"z".repeat(32)}/pack`)).status === 404, "a made-up link gets nothing");

    // A cancelled booking: the pack says so, and it can't be sent
    await db.crewPlan.update({ where: { id: bookingId }, data: { status: "cancelled" } });
    ok((await json(await a(path))).cancelled === true, "a cancelled booking's pack says so");
    ok((await a(path, { pickIds: [pickOf(hand.id)], pdf })).status === 409, "…and can't be sent");
    ok(await db.crewPlanMessage.count({ where: { planId: bookingId } }) === 1, "nothing else was sent");
  } finally {
    if (made.entity) {
      const plans = (await db.crewPlan.findMany({ where: { hire: { entityId: made.entity } }, select: { id: true } }).catch(() => [])).map(p => p.id);
      if (plans.length) {
        await db.crewAccommodation.deleteMany({ where: { planId: { in: plans } } }).catch(() => {});
        await db.purchaseOrder.deleteMany({ where: { crewPlanId: { in: plans } } }).catch(() => {});
        await db.crewPlanMessage.deleteMany({ where: { planId: { in: plans } } }).catch(() => {});
        await db.crewPlanPick.deleteMany({ where: { planId: { in: plans } } }).catch(() => {});
        await db.crewPlan.deleteMany({ where: { id: { in: plans } } }).catch(() => {});
      }
      await db.crewOffer.deleteMany({ where: { job: { hire: { entityId: made.entity } } } }).catch(() => {});
      await db.crewJob.deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      for (const m of ["rentalQuoteVersion", "rentalHireLine", "rentalHireCharge", "rentalHireSection"]) await db[m].deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    }
    if (made.hotels.length) await db.hotel.deleteMany({ where: { id: { in: made.hotels } } }).catch(() => {});
    if (made.crew.length) await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
