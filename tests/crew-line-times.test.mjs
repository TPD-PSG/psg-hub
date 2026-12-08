import { run } from "./lib.mjs";
import { crewLineText, crewLineFields, crewLineFromRate, hoursBetween, readTime } from "../lib/crewLines.ts";
import { fromCrewLines } from "../lib/crewPlanCore.ts";

// Crew lines with times, and crew-only jobs (8 Dec 2026), like Flex: a crew line has its own day,
// start and finish times (the hours come from them) and is priced by the hour (every hour, no break
// off) or by the day. A quote can be a kit hire or a crew job (no kit). Own test space and data.
export default () => run("crew-line-times", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(hoursBetween("09:00", "22:00") === 13 && hoursBetween("18:00", "22:00") === 4 && hoursBetween("08:30", "17:00") === 8.5, "the hours are start to finish, every hour counted");
  ok(hoursBetween("22:00", "06:00") === 8 && hoursBetween("09:00", "09:00") === 24 && hoursBetween("09:00", null) === null, "a finish at or before the start runs past midnight; no finish, no hours");
  ok(readTime("8:00") === "08:00" && readTime("24:00") === null && readTime("9am") === null, "times are 24-hour HH:MM");
  ok(crewLineText("Stage crew", 3, 1, 13) === "Crew: 3 × Stage crew, 1 day of 13 hours" && crewLineText("Stage crew", 3, 2) === "Crew: 3 × Stage crew, 2 days", "the line says its hours when it has times, and reads as before when it hasn't");
  const one = crewLineFields({ crewRole: "Crew chief", crewPeople: 1, crewDays: 1, crewStart: "09:00", crewEnd: "22:00", crewDate: "2099-06-27", crewUnit: "hour" });
  ok(one.hours === 13 && one.start === "09:00" && one.date === "2099-06-27" && one.unit === "hour", "a line with its day, times and an hourly rate");
  ok("error" in crewLineFields({ crewRole: "Crew chief", crewStart: "09:00" }) && "error" in crewLineFields({ crewRole: "Crew chief", crewStart: "09:00", crewEnd: "late" }), "a start needs a finish, and both are times");
  ok("error" in crewLineFields({ crewRole: "Crew chief", crewUnit: "hour" }) && "error" in crewLineFields({ crewRole: "Crew chief", crewDate: "27/06" }), "by the hour needs times; the day must be a date");
  ok(crewLineFromRate({ role: "Stage crew", unit: "hour", hours: 10, payRate: 22.5, chargeRate: 27.5 }, 13).unitPrice === 357.5, "an hourly rate on a line with times is charged for every one of its hours");
  const plan = fromCrewLines([{ role: "Stage crew", people: 3, days: 1, first: "2099-06-27", call: "09:00", end: "22:00" }]);
  const cell = Object.values(plan.cells)[0];
  ok(cell.call === "09:00" && cell.end === "22:00" && cell.count === 3, "a booking started from the lines has their call and finish times");

  // ── On a quote ─────────────────────────────────────────────────────────────
  const [, , member] = users;
  const m = await login(member.email);
  const json = r => r.json();
  const send = (url, method, body) => m(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  const crewIds = [], planIds = [];
  try {
    entity = await db.entity.create({ data: { name: "Crew times co", slug: "rentals-crewtimes", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-crewtimes/rentals";
    ok((await send(`${S}/hires`, "POST", { title: "ZZ job", kind: "gig", outDate: "2099-06-27", returnDate: "2099-06-28" })).status === 400, "a quote is a kit hire or a crew job");
    // A crew job, day by day: the same roles on two days with different headcounts
    const line = (people, date, extra = {}) => ({ crewRole: "Stage crew", crewPeople: people, crewDays: 1, crewDate: date, crewStart: "09:00", crewEnd: "22:00", crewUnit: "hour", unitPrice: 27.5 * 13, unitCost: 22.5 * 13, ...extra });
    let r = await send(`${S}/hires`, "POST", { title: "ZZ crew load in", kind: "crew", outDate: "2099-06-27", returnDate: "2099-06-28", charges: [
      { crewRole: "Crew chief", crewPeople: 1, crewDays: 2, crewDate: "2099-06-27", crewStart: "09:00", crewEnd: "22:00", crewUnit: "hour", unitPrice: 32 * 13, unitCost: 27 * 13 },
      line(3, "2099-06-27"), line(6, "2099-06-28"),
    ] });
    const job = await json(r);
    ok(r.status === 201 && job.kind === "crew", "a crew job quote saves as a crew job");
    const chief = job.charges.find(c => c.crewRole === "Crew chief");
    ok(chief.description === "Crew: 1 × Crew chief, 2 days of 13 hours" && chief.crewStart === "09:00" && chief.crewUnit === "hour" && chief.crewDate.startsWith("2099-06-27") && chief.unitPrice === 416, "each line keeps its day, times and hourly rate");
    ok(job.totals.charges === 2 * 416 + 3 * 357.5 + 6 * 357.5, "the total is every hour of every person on every day");
    ok((await send(`/api/rentals/hires/${job.id}`, "PATCH", { kind: "hire" }).then(json)).kind === "crew", "a crew job stays a crew job");
    ok((await send(`/api/rentals/hires/${job.id}`, "PATCH", { charges: [line(2, "2099-06-27", { crewEnd: "" })] })).status === 400, "a line with a start and no finish isn't saved");

    // Confirmed: each line is a crew job on its own day, with its call and finish
    r = await send(`/api/rentals/hires/${job.id}`, "PATCH", { status: "confirmed" });
    const g = await json(r);
    ok(r.status === 200 && g.crewMade === 3, "confirming makes each crew line a crew job");
    // …and starts its booking in Crew › Bookings, at Quote, linked to the hire (8 Dec 2026, Toby)
    if (g.bookingId) planIds.push(g.bookingId);
    const booking = g.bookingId ? await db.crewPlan.findUnique({ where: { id: g.bookingId } }) : null;
    const bc = booking ? JSON.parse(booking.content) : null;
    ok(booking?.hireId === job.id && booking.status === "quote" && booking.quoted === 2 * 416 + 9 * 357.5 && bc.days.length === 2 && booking.entityId === entity.id, "confirming also starts its crew booking at Quote, with the quote's days and price");
    r = await send(`/api/rentals/hires/${job.id}`, "PATCH", { status: "confirmed" });
    ok((await json(r)).bookingId == null && (await db.crewPlan.count({ where: { hireId: job.id } })) === 1, "saving the confirmed job again doesn't make a second booking");
    const jobs = await db.crewJob.findMany({ where: { hireId: job.id }, include: { charge: true }, orderBy: { id: "asc" } });
    const day2 = jobs.find(j => j.places === 6);
    ok(day2 && day2.date.toISOString().startsWith("2099-06-28") && day2.callTime === "09:00" && day2.endTime === "22:00" && day2.hours === 13, "the second day's line is a job on that day, 09:00 to 22:00");
    // Changing the job keeps the line's times and day
    r = await send(`/api/crew-jobs/${day2.id}`, "PATCH", { places: 5 });
    const ch = await db.rentalHireCharge.findFirst({ where: { crewJobId: day2.id } });
    ok(r.status === 200 && ch.description === "Crew: 5 × Stage crew, 1 day of 13 hours" && ch.crewStart === "09:00" && ch.crewDate.toISOString().startsWith("2099-06-28"), "the quoted line follows the job and keeps its times");

    // Duplicated to a new date: still a crew job, the lines' days move with it
    r = await send(`/api/rentals/hires/${job.id}/duplicate`, "POST", { outDate: "2099-07-04" });
    const copy = await json(r);
    const moved = copy.charges.find(c => c.crewRole === "Crew chief");
    ok(r.status === 201 && copy.kind === "crew" && moved.crewDate.startsWith("2099-07-04") && moved.crewStart === "09:00" && moved.crewUnit === "hour", "a copy is a crew job, its lines moved to the new dates with their times");

    // A kit hire can still have crew, with times
    r = await send(`${S}/hires`, "POST", { title: "ZZ kit with crew", outDate: "2099-06-27", returnDate: "2099-06-29", charges: [line(2, "", { crewDate: null })] });
    const kit = await json(r);
    ok(r.status === 201 && kit.kind === "hire" && kit.charges[0].crewStart === "09:00" && kit.charges[0].crewDate === null, "a kit hire takes crew lines with times too (on the hire's first day)");

    // Capacity: who in the crew directory could do it, day by day
    const tag = Date.now().toString(36);
    const role = `ZZ Cap rigger ${tag}`;
    for (const n of ["A", "B", "C"]) crewIds.push((await db.crew.create({ data: { name: `ZZ Cap ${n} ${tag}`, discipline: role, worksFor: "psg", workerType: "crew", email: `cap-${n.toLowerCase()}-${tag}@example.test` } })).id);
    await db.crewUnavailable.create({ data: { crewId: crewIds[0], startDate: new Date("2099-09-02"), endDate: new Date("2099-09-02"), reason: "Away" } });
    r = await send(`${S}/crew-capacity`, "POST", { lines: [{ role, date: "2099-09-01", days: 2, people: 3 }, { role: "", date: "2099-09-01" }] });
    const cap = (await json(r)).rows;
    const d1 = cap?.find(x => x.date === "2099-09-01"), d2 = cap?.find(x => x.date === "2099-09-02");
    ok(r.status === 200 && cap.length === 2 && d1.needed === 3 && d1.inDirectory === 3 && d1.free === 3 && d1.short === 0, "capacity: 3 people do the role and all 3 are free on day one");
    ok(d2.free === 2 && d2.short === 1 && !d2.freeNames.some(nm => nm.startsWith("ZZ Cap A")), "on day two one can't work, so it's short by one, and the free list leaves them out");
    const other = await db.crewPlan.create({ data: { name: `ZZ Cap other ${tag}`, status: "confirmed", content: JSON.stringify({ days: [{ id: "d1", date: "2099-09-01", label: "" }], roles: [{ id: "r1", role, type: "crew", kit: null }], cells: { "r1:d1": { count: 2, call: null, end: null, split: null, notes: null, kit: null } } }) } });
    planIds.push(other.id);
    const cap2 = (await json(await send(`${S}/crew-capacity`, "POST", { lines: [{ role, date: "2099-09-01", people: 3 }] }))).rows;
    ok(cap2[0].wantedElsewhere === 2 && cap2[0].short === 2, "another booking wanting 2 of them that day leaves it short by 2");
    ok((await send(`${S}/crew-capacity`, "POST", { lines: "x" })).status === 400, "it needs a list of lines");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: planIds } } });
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
  }
});
