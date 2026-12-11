import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7f (10 Dec 2026): crew bookings from a crew quote. The phone confirms a crew
// quote (its crew lines become crew jobs and a booking is started at Quote, as on the website), finds the
// booking from the quote (/api/staff-app/hire-quotes/[id]/crew), picks a freelancer and sends them for a PO.
// No PO is raised here (that tells Finance): only Send for PO's refusals are checked.
// Nobody is sent anything. Own test data (example.test, ZZ names), removed at the end.
export default () => run("app-crew-bookings", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10); };

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["adm", "fre"].map(x => `app-cb-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], entity: null, crew: [], venue: null };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const adm = await user(emails[0], `ZZ CB Adm ${tag}`, "admin"), fre = await user(emails[1], `ZZ CB Fre ${tag}`, "freelancer");
    made.users.push(adm.id, fre.id);
    // Its own made-up address for the sign-in limit (30 per 15 minutes per address): the whole suite runs from one in CI
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const a = await phone(emails[0], "571341"), f = await phone(emails[1], "571342");

    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-cb-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = rentals.id;
    const role = `ZZ Rigger ${tag}`;
    const lancer = await db.crew.create({ data: { name: `ZZ Lancer ${tag}`, discipline: role, workerType: "freelancer", worksFor: "psg" } });
    const hand = await db.crew.create({ data: { name: `ZZ Hand ${tag}`, discipline: role, workerType: "crew", worksFor: "psg" } });
    made.crew.push(lancer.id, hand.id);

    // A crew quote with two days of riggers, as the phone saves it
    const q = await json(await a(`/api/spaces/${rentals.slug}/rentals/hires`, { title: `ZZ Arena ${tag}`, kind: "crew", outDate: iso(20), returnDate: iso(21), vatRate: 20, clientName: `ZZ Client ${tag}` }));
    const line = date => ({ crewRole: role, crewPeople: 2, crewDays: 1, crewDate: date, crewStart: "08:00", crewEnd: "18:00", crewUnit: null, crewDayUnits: 1, crewActivity: "Load in", unitPrice: 250, unitCost: null });
    // Its Venue / site picked from Venues (11 Dec 2026: the venue now comes over to the booking)
    const venue = await db.venue.create({ data: { name: `ZZ CB Venue ${tag}`, type: "theatre", city: "York", postcode: "YO1 7HD" } });
    made.venue = venue.id;
    let r = await a(`/api/rentals/hires/${q.id}`, { outDate: iso(20), returnDate: iso(21), deliveryTo: `ZZ CB Venue ${tag}\nYork\nYO1 7HD`, charges: [line(iso(20)), line(iso(21))] }, "PATCH");
    ok(r.status === 200, "the crew quote is saved");

    // Before it's confirmed: no bookings yet
    let g = await json(await a(`/api/staff-app/hire-quotes/${q.id}/crew`));
    ok(g.status === "quote" && g.bookings?.length === 0 && g.jobs?.count === 0, "a quote has no crew bookings yet");

    // Confirmed from the phone: crew jobs and a booking at Quote
    r = await a(`/api/rentals/hires/${q.id}`, { status: "confirmed" }, "PATCH");
    g = await json(r);
    ok(r.status === 200 && g.status === "confirmed" && g.crewMade === 2 && Number.isInteger(g.bookingId), "confirming makes its crew jobs and starts a booking");
    const bookingId = g.bookingId;
    ok((await db.crewPlan.findUnique({ where: { id: bookingId }, select: { venueId: true } }))?.venueId === venue.id, "the booking gets the quote's venue");
    g = await json(await a(`/api/staff-app/hire-quotes/${q.id}/crew`));
    const b = g.bookings?.[0];
    ok(g.bookings?.length === 1 && b.id === bookingId && b.status === "quote" && b.needed === 4 && b.open === 4 && b.poWaiting === 0, "the phone finds the booking from the quote, with 4 places to fill");
    ok(g.jobs?.count === 2 && g.jobs.places === 4 && g.jobs.booked === 0, "…and its crew jobs");

    // The booking, as the phone's booking screen loads it
    g = await json(await a(`/api/crew/plans/${bookingId}`));
    const roleId = g.plan?.content?.roles?.find(x => x.role === role)?.id;
    ok(!!roleId && g.canEdit === true, "the booking opens on the phone with its role");

    // Pick the freelancer and a crew member (no one is told yet)
    r = await a(`/api/crew/plans/${bookingId}/people`, { roleId, crewId: lancer.id, confirmClash: true });
    const p1 = await json(r);
    r = await a(`/api/crew/plans/${bookingId}/people`, { roleId, crewId: hand.id, confirmClash: true });
    const p2 = await json(r);
    const pickOf = (v, crewId) => v.picks?.find(k => k.crewId === crewId);
    ok(pickOf(p2, lancer.id) && pickOf(p2, hand.id) && Array.isArray(p2.pos), "two people are picked, and the booking lists its POs");
    g = await json(await a(`/api/staff-app/hire-quotes/${q.id}/crew`));
    ok(g.bookings?.[0]?.open === 0, "…and the quote's booking shows its places filled");

    // Send for PO: only freelancers. A freelancer isn't sent here: a PO raised for one tells Finance (and a
    // role may match a real rate on the shared rate card), so only the refusals are checked
    r = await a(`/api/crew/plans/${bookingId}/po-request`, { pickIds: [pickOf(p2, hand.id).id] });
    g = await json(r);
    ok(r.status === 400 && /freelancer/i.test(g.error ?? ""), "a crew member (paid by self-bill) isn't sent for a PO");
    ok(await db.purchaseOrder.count({ where: { crewPlanId: bookingId } }) === 0, "no PO was raised (Finance isn't told)");
    ok((await a(`/api/crew/plans/${bookingId}/po-request`, { pickIds: [] })).status === 400, "nobody ticked is refused");

    // Who can
    ok(![200, 201].includes((await f(`/api/staff-app/hire-quotes/${q.id}/crew`)).status), "a freelancer can't see a quote's crew");
    ok(![200, 201].includes((await f(`/api/crew/plans/${bookingId}/po-request`, { pickIds: [pickOf(p2, lancer.id).id] })).status), "…nor send for a PO");
    ok((await a(`/api/staff-app/hire-quotes/999999999/crew`)).status === 404, "no such quote");
    ok(p1 && await db.crewPlanMessage.count({ where: { planId: bookingId } }) === 0, "nobody was sent anything");
  } finally {
    if (made.entity) {
      const plans = (await db.crewPlan.findMany({ where: { hire: { entityId: made.entity } }, select: { id: true } }).catch(() => [])).map(p => p.id);
      if (plans.length) {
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
    if (made.crew.length) await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
    if (made.venue) await db.venue.deleteMany({ where: { id: made.venue } }).catch(() => {});
  }
});
