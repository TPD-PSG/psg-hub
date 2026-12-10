import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7g (10 Dec 2026): accommodation on a crew booking from the phone, as the
// website's Accommodation section. The phone lists the booking's hotels, adds one typed in (saved to the
// Hotels directory) or from the directory, saves who's staying (dates, ref, rate a night, who pays) and
// takes a hotel off. Nobody is sent anything. Own test data (example.test, ZZ names), removed at the end.
export default () => run("app-crew-stays", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10); };

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["adm", "fre"].map(x => `app-cs-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], entity: null, crew: [], hotels: [] };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const adm = await user(emails[0], `ZZ CS Adm ${tag}`, "admin"), fre = await user(emails[1], `ZZ CS Fre ${tag}`, "freelancer");
    made.users.push(adm.id, fre.id);
    // Its own made-up address for the sign-in limit (30 per 15 minutes per address)
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const a = await phone(emails[0], "571351"), f = await phone(emails[1], "571352");

    // A booking with two people on it: a confirmed crew quote, then picks (no one is told)
    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-cs-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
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

    // The Accommodation section, as the booking screen loads it
    const path = `/api/crew/plans/${bookingId}/accommodation`;
    let g = await json(await a(path));
    ok(g.canEdit === true && g.blocks?.length === 0 && g.people?.length === 2 && g.firstDay === iso(30) && g.lastDay === iso(31), "no hotels yet; the two people and the booking's dates are there");

    // Add a hotel typed in: it goes in the Hotels directory too
    const name = `ZZ Hotel ${tag}`;
    let r = await a(path, { hotel: { name, phone: "01234 567890", address: "1 ZZ Street", city: "ZZ Town", postcode: "ZZ1 1ZZ" } });
    g = await json(r);
    const hotel = await db.hotel.findFirst({ where: { name } });
    if (hotel) made.hotels.push(hotel.id);
    ok(r.status === 201 && Number.isInteger(g.added) && g.blocks?.length === 1 && g.blocks[0].inDirectory && hotel?.postcode === "ZZ1 1ZZ", "a hotel typed in is added, and kept in the Hotels directory");
    const accId = g.added;
    ok(g.hotels?.some(h => h.id === hotel?.id), "…and the directory list offers it next time");

    // Add the same hotel again from the directory, then take it off
    r = await a(path, { hotelId: hotel.id });
    g = await json(r);
    ok(r.status === 201 && g.blocks?.length === 2, "a hotel picked from the directory is added");
    r = await a(`${path}/${g.added}`, null, "DELETE");
    ok(r.status === 200 && (await json(r)).blocks?.length === 1, "…and taken off the booking");
    ok(await db.hotel.count({ where: { id: hotel.id } }) === 1, "the directory keeps the hotel");
    ok((await a(path, { hotelId: 999999999 })).status === 400, "a hotel not in the directory is refused");
    ok((await a(path, { hotel: { name: " " } })).status === 400, "a hotel needs a name");

    // Who's staying: the phone saves the whole hotel (details, who pays, people)
    const body = stays => ({ hotel: { name, phone: "01234 567890", address: "1 ZZ Street", city: "ZZ Town", postcode: "ZZ1 1ZZ" }, breakfast: true, vanParking: true, paidBy: "us", notes: "Late check-in arranged", stays });
    r = await a(`${path}/${accId}`, body([
      { pickId: pickOf(hand.id), checkIn: iso(29), checkOut: iso(31), bookingRef: "ZZREF1", ratePerNight: 80 },
      { pickId: pickOf(lancer.id), checkIn: iso(29), checkOut: iso(31), bookingRef: null, ratePerNight: null },
    ]), "PUT");
    g = await json(r);
    const blk = g.blocks?.find(x => x.id === accId);
    ok(r.status === 200 && blk?.stays?.length === 2 && blk.breakfast && blk.vanParking && blk.paidBy === "us" && blk.notes === "Late check-in arranged", "who's staying is saved, with breakfast, van parking, who pays and notes");
    ok(g.totals?.us === 160 && g.totals.nights === 4 && g.totals.client === 0, "the totals: 2 nights at £80 we pay, 4 nights in all");
    ok(await db.crewPlanPick.count({ where: { id: { in: [pickOf(hand.id), pickOf(lancer.id)] }, hotel: "booked" } }) === 2, "both are marked as hotel booked by us on Pick people");

    // What's checked
    r = await a(`${path}/${accId}`, body([{ pickId: pickOf(hand.id), checkIn: iso(31), checkOut: iso(29) }]), "PUT");
    ok(r.status === 400 && /Row 1/.test((await json(r)).error ?? ""), "check-out before check-in is refused, naming the row");
    ok((await a(`${path}/${accId}`, body([{ pickId: 999999999, checkIn: iso(29), checkOut: iso(31) }]), "PUT")).status === 400, "someone not on the booking is refused");
    ok((await a(`${path}/${accId}`, { ...body([]), paidBy: "them" }, "PUT")).status === 400, "who pays is us or the client");
    ok((await json(await a(path))).blocks?.find(x => x.id === accId)?.stays?.length === 2, "a refused save changes nothing");

    // Who can
    ok(![200, 201].includes((await f(path)).status), "a freelancer can't see a booking's accommodation");
    ok(![200, 201].includes((await f(path, { hotelId: hotel.id })).status), "…nor add a hotel");
    ok(![200, 201].includes((await f(`${path}/${accId}`, null, "DELETE")).status), "…nor take one off");
    ok((await a(`${path}/999999999`, body([]), "PUT")).status === 404, "no such hotel on the booking");

    // Take the hotel off: its stays go too
    r = await a(`${path}/${accId}`, null, "DELETE");
    ok(r.status === 200 && (await json(r)).blocks?.length === 0 && await db.crewStay.count({ where: { accommodationId: accId } }) === 0, "taking the hotel off removes its stays");
    ok(await db.crewPlanMessage.count({ where: { planId: bookingId } }) === 0, "nobody was sent anything");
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
