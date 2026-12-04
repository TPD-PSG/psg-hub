import { run, BASE } from "./lib.mjs";
import { onDay, onAnyDay, partOfDay, runStays, nightsToBook, runIcs } from "../lib/crewRun.ts";

// Crew booking, part 3 (5 Dec 2026): once booked, a run of days shows on exactly its days: call
// sheets, the production overview, the calendar, the crew member's own calendar file, and the hotel
// rooms still to book.
export default () => run("crew-run-days", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const R = [{ label: "Paperwork", date: null, days: 1 }, { label: "In", date: "2099-03-02", days: 1 }, { label: "In", date: "2099-03-03", days: 0.5 }, { label: "Tech", date: "2099-03-04", days: 1 }, { label: "Show", date: "2099-03-07", days: 1 }, { label: "Out", date: "2099-03-08", days: 1 }];
  const J = JSON.stringify(R);
  ok(onDay(J, "2099-03-03") === true && onDay(J, "2099-03-05") === false && onDay(null, "2099-03-05") === null && onDay(JSON.stringify([{ label: "P", date: null, days: 1 }]), "2099-03-05") === null, "on exactly the run's days (no run, or no dates yet: go by start and end)");
  ok(onAnyDay(J, "2099-03-05", "2099-03-07") === false && onAnyDay(J, "2099-03-05", "2099-03-08") === true, "any day in a week");
  ok(partOfDay(J, "2099-03-03") === "½ day" && partOfDay(J, "2099-03-02") === null, "a half day is marked");
  const stays = runStays(R);
  ok(stays.length === 2 && stays[0].checkIn === "2099-03-02" && stays[0].checkOut === "2099-03-04" && stays[0].nights === 2 && stays[1].checkIn === "2099-03-07" && stays[1].nights === 1, "a room for each stretch of back-to-back days, out on the last day");
  ok(runStays([{ label: "x", date: "2099-03-02", days: 1 }]).length === 0, "a single day needs no room");
  ok(nightsToBook(stays[0], []).join() === "2099-03-02,2099-03-03" && nightsToBook(stays[0], [{ checkIn: "2099-03-02T00:00:00.000Z", checkOut: "2099-03-03T00:00:00.000Z" }]).join() === "2099-03-03" && nightsToBook(stays[0], [{ checkIn: "2099-03-01", checkOut: "2099-03-05" }]).length === 0, "nights already booked drop off");
  const ics = runIcs({ uid: "t1", role: "Carpenter", what: "Show, the musical", run: R, callTime: "08:00", location: "The Venue", stamp: new Date("2099-01-01T00:00:00Z") });
  ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && (ics.match(/BEGIN:VEVENT/g) ?? []).length === 5 && ics.includes("DTSTART;VALUE=DATE:20990303") && ics.includes("DTEND;VALUE=DATE:20990304") && ics.includes("SUMMARY:Carpenter · Show\\, the musical") && ics.includes("DESCRIPTION:In · ½ day · Call 08:00"), "a calendar file: one all-day event per dated day");

  // ── On the Hub ─────────────────────────────────────────────────────────────
  const [free, , member, admin] = users;
  const m = await login(member.email), a = await login(admin.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let prod = null;
  const crewIds = [];
  try {
    prod = await db.production.create({ data: { name: "Run days test show", type: "play", status: "planning" } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    await db.productionTeam.create({ data: { productionId: prod.id, userId: admin.id } });
    const ann = await db.crew.create({ data: { name: "Ann Days", discipline: "Carpenter", email: "ann.days@example.test" } });
    const old = await db.crew.create({ data: { name: "Ollie Range", discipline: "Electrician" } });
    crewIds.push(ann.id, old.id);
    const coster = await db.staffingCoster.create({ data: { productionId: prod.id, name: "Get-in", status: "signed_off", content: JSON.stringify({ days: [{ id: "dp", label: "Paperwork", date: null }, ...R.filter(d => d.date).map((d, i) => ({ id: `d${i}`, label: d.label, date: d.date }))], departments: [{ id: "c", name: "Carpenters", code: null }], rows: [{ id: "ann", deptId: "c", position: "Carpenter", crewId: ann.id, name: null, rate: 300, days: { dp: 1, d0: 1, d1: 0.5, d2: 1, d3: 1, d4: 1 } }], notes: null }) } });
    // Someone on the old way: start and end dates, every day between
    await db.productionCrew.create({ data: { productionId: prod.id, crewId: old.id, role: "LX", startDate: new Date("2099-03-01"), endDate: new Date("2099-03-10") } });
    let r = await send(m, `/api/costers/${coster.id}/crewing`, "POST", { moves: [{ rowId: "ann", via: "psg", payRate: 250, callTime: "08:00", location: "The Venue" }] });
    ok(r.status === 201, "moved across");
    const offer = await db.crewOffer.findFirst({ where: { crewId: ann.id }, include: { job: true } });
    ok((await fetch(`${BASE}/api/crew-offer/${offer.token}/ics`)).status === 404, "no calendar file until they're booked");
    let pub = await json(await fetch(`${BASE}/api/crew-offer/${offer.token}`));
    ok(!pub.job.calendar, "and no calendar button");
    r = await send(m, `/api/crew-offers/${offer.id}`, "PATCH", { action: "book", tell: false });
    ok(r.status === 200, "booked");
    pub = await json(await fetch(`${BASE}/api/crew-offer/${offer.token}`));
    const cal = await fetch(`${BASE}/api/crew-offer/${offer.token}/ics`);
    const text = await cal.text();
    ok(pub.job.calendar && cal.status === 200 && (cal.headers.get("content-type") ?? "").startsWith("text/calendar") && (text.match(/BEGIN:VEVENT/g) ?? []).length === 5 && text.includes("LOCATION:The Venue"), "booked: their days as a calendar file, from their link");

    // Call sheets follow the exact days
    const sheet = async date => (await json(await send(m, `/api/productions/${prod.id}/call-sheets`, "POST", { date }))).entries ?? [];
    let e = await sheet("2099-03-03");
    ok(e.some(x => x.name === "Ann Days" && x.role === "Carpenter (½ day)") && e.some(x => x.name === "Ollie Range"), "on a run day: on the call sheet, a half day marked");
    e = await sheet("2099-03-05");
    ok(!e.some(x => x.name === "Ann Days") && e.some(x => x.name === "Ollie Range"), "on a day off in the middle of the run: not on it (the old way still covers every day)");
    e = await sheet("2099-03-08");
    ok(e.some(x => x.name === "Ann Days" && x.role === "Carpenter"), "back on for the last day");

    // The calendar: crew on each of their days, for PSG staff
    const events = await json(await a("/api/calendar"));
    const crewDays = events.filter(x => x.type === "crew" && x.productionId === prod.id);
    ok(crewDays.length === 5 && crewDays.some(x => x.startDate === "2099-03-03" && x.notes.includes("Ann Days (Carpenter, ½ day)")) && !crewDays.some(x => x.startDate === "2099-03-05"), "the calendar shows crew on exactly their days");
    ok(!(await json(await f("/api/calendar"))).some(x => x.type === "crew"), "freelancers don't see it");

    // Rooms to book: what the Accommodation tab works from
    const pc = await db.productionCrew.findFirst({ where: { productionId: prod.id, crewId: ann.id } });
    ok(pc && JSON.parse(pc.runDays).length === 6 && runStays(JSON.parse(pc.runDays)).reduce((n, s) => n + s.nights, 0) === 3, "their stays come from the run: 3 nights to book");
  } finally {
    if (prod) await db.production.delete({ where: { id: prod.id } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
