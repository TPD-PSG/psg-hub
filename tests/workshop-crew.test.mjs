import crypto from "crypto";
import { run } from "./lib.mjs";
import { staffingSummary, bookingDays } from "../lib/staffing.ts";
import { readWorkshopDay, cleanWorkshopDay, workshopHours, workshopDays, workshopWeeks, mondayOf, inWeek, DEFAULT_WORKSHOP_DAY } from "../lib/workshopDayCore.ts";

// Replacing TeamTrack, TWS stage part b (7 Dec 2026): the workshop day (08:00–16:30, 30-minute lunch,
// as settings), bank holidays left out of workshop days, and the "Who's in the workshop" grid with
// bookings, Busy (PSG) and Not available. Own test data (example.test), removed at the end.
export default () => run("workshop-crew", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(workshopHours(DEFAULT_WORKSHOP_DAY) === 8 && readWorkshopDay(null).start === "08:00" && readWorkshopDay("not json").end === "16:30", "the standard day is 08:00–16:30 with 30 minutes for lunch: 8 hours");
  ok(readWorkshopDay(JSON.stringify({ start: "07:30", end: "16:00", lunchMinutes: 45, location: "Unit 4" })).location === "Unit 4", "saved settings are read back");
  ok("error" in cleanWorkshopDay({ start: "17:00", end: "08:00" }) && "error" in cleanWorkshopDay({ start: "8am" }) && "error" in cleanWorkshopDay({ lunchMinutes: 500 }) && "error" in cleanWorkshopDay({ start: "08:00", end: "08:30", lunchMinutes: 30 }), "nonsense days are refused");
  ok(cleanWorkshopDay({ location: "  Unit 4,   Woking  " }).data?.location === "Unit 4, Woking", "the address is tidied");
  ok(workshopDays("2026-12-21", "2027-01-03").join() === "2026-12-21,2026-12-22,2026-12-23,2026-12-24,2026-12-29,2026-12-30,2026-12-31", "workshop days skip weekends and bank holidays (Christmas, Boxing Day substitute, New Year)");
  ok(workshopDays("2026-12-07", "2026-12-06").length === 0, "an end before the start has no days");
  ok(mondayOf("2026-12-27") === "2026-12-21" && mondayOf("2026-12-21") === "2026-12-21", "weeks start on Monday");
  const ws = workshopWeeks("2026-12-21", 3);
  ok(ws[0].bankHolidays.join() === "2026-12-25" && ws[0].workDays === 4 && ws[1].bankHolidays.join() === "2026-12-28,2027-01-01" && ws[1].workDays === 3 && ws[2].workDays === 5, "week headings carry their bank holidays and work-day counts");
  ok(inWeek("2026-12-18", "2026-12-21", ws[0]) && !inWeek("2026-12-14", "2026-12-20", ws[0]), "a booking touches the weeks it overlaps");

  ok(bookingDays({ startDate: new Date("2026-12-21"), endDate: new Date("2026-12-31") }) === 7 && bookingDays({ startDate: null, endDate: null }) === 0, "a booking's days default to its workshop days");
  const sum = staffingSummary({ carpentry: 10 }, [{ department: "carpentry", days: null, startDate: "2026-12-21", endDate: "2026-12-31" }, { department: "carpentry", days: 2 }]);
  ok(sum.find(x => x.department === "carpentry")?.assigned === 9, "the staffing readout counts typed days, or the workshop days when none are typed");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, crew: [], plans: [], jobs: [] };
  try {
    made.entity = await db.entity.create({ data: { name: `ZZ Who's in ${tag}`, slug: `zz-in-${tag}`, hasSpace: true } });
    const slug = made.entity.slug;
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

    // The workshop day
    let d = await json(await m(`/api/spaces/${slug}/workshop-day`));
    ok(d.day?.start === "08:00" && d.hours === 8 && d.canEdit === false, "everyone in the space sees the standard day");
    ok((await send(m, `/api/spaces/${slug}/workshop-day`, "PUT", { start: "07:30" })).status === 403, "only workshop managers change it");
    ok((await send(a, `/api/spaces/${slug}/workshop-day`, "PUT", { start: "07:30", end: "07:00" })).status === 400, "a day that ends before it starts is refused");
    let r = await send(a, `/api/spaces/${slug}/workshop-day`, "PUT", { start: "07:30", end: "16:00", lunchMinutes: 30, location: "Unit 4, Woking" });
    d = await json(r);
    ok(r.status === 200 && d.hours === 8 && (await json(await m(`/api/spaces/${slug}/workshop-day`))).day.location === "Unit 4, Woking", "a manager sets the day and the address");
    ok((await f(`/api/spaces/${slug}/workshop-crew`)).status === 403, "freelancers don't see the grid");

    // People: Ann is booked and also works for PSG; Ben is pencilled and said he's free another week
    const ann = await db.crew.create({ data: { name: `ZZ In Ann ${tag}`, email: `in-ann-${tag}@example.test`, discipline: "Carpenter", workerType: "freelancer", worksFor: "both" } });
    made.crew.push(ann.id);
    const annP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ In Ann ${tag}`, primaryDiscipline: "carpentry", crewId: ann.id } });
    const benP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ In Ben ${tag}`, primaryDiscipline: "scenic", availability: { create: [{ fromDate: new Date("2099-05-18"), toDate: new Date("2099-05-22") }] } } });
    await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ In Gone ${tag}`, archived: true } });
    const job = await db.job.create({ data: { number: `J-2099-${tag}`, title: "Palace flats", jobType: "workshop", entityId: made.entity.id, stage: "build" } });
    made.jobs.push(job.id);
    await db.buildStaff.create({ data: { jobId: job.id, profileId: annP.id, department: "carpentry", status: "booked", startDate: new Date("2099-05-01"), endDate: new Date("2099-05-07") } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: benP.id, department: "scenic", status: "pencil", startDate: new Date("2099-05-04"), endDate: new Date("2099-05-06") } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: benP.id, department: "carpentry", status: "contacted", startDate: new Date("2099-05-11"), endDate: new Date("2099-05-12") } });
    // Ann on a PSG crew booking the week after, and not available the week after that
    const cell = { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const plan = await db.crewPlan.create({ data: { name: `ZZ In secret PSG job ${tag}`, content: JSON.stringify({ days: [{ id: "d1", date: "2099-05-12", label: "In" }], roles: [{ id: "r", role: "Carpenter", type: "freelancer" }], cells: { "r:d1": cell } }) } });
    made.plans.push(plan.id);
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "r", crewId: ann.id, dayIds: JSON.stringify(["d1"]), status: "confirmed", token: `zzin${tag}${Date.now()}abcdefghijkl` } });
    await db.crewUnavailable.create({ data: { crewId: ann.id, startDate: new Date("2099-05-20"), endDate: new Date("2099-05-21") } });

    d = await json(await m(`/api/spaces/${slug}/workshop-crew?from=2099-05-06&weeks=4`));
    const row = id => d.rows?.find(x => x.id === id);
    ok(d.weeks?.[0]?.monday === "2099-05-04" && d.weeks.length === 4 && d.day?.start === "07:30" && d.canEditDay === false, "four weeks from the Monday, with the workshop day");
    ok(d.rows?.length === 2 && !d.rows.some(x => x.name.includes("Gone")), "archived people are left off");
    const a0 = row(annP.id)?.cells;
    ok(a0?.[0]?.[0]?.kind === "booked" && a0[0][0].days === 4 && a0[0][0].label.includes("Palace flats") && a0[0][0].jobId === job.id, "Ann's booking shows in its week with her workshop days that week");
    ok(a0?.[1]?.length === 1 && a0[1][0].kind === "psg" && a0[1][0].label === "Busy (PSG)" && !JSON.stringify(d).includes("secret PSG job"), "PSG work shows only as Busy (PSG)");
    ok(a0?.[2]?.[0]?.kind === "off" && a0[2][0].label === "Not available", "days she can't work show as Not available");
    const b0 = row(benP.id)?.cells;
    ok(b0?.[0]?.[0]?.kind === "pencil" && b0[0][0].days === 3 && b0[1].length === 0, "Ben's pencil shows; a contacted-only booking doesn't");
    ok(b0?.[2]?.[0]?.kind === "free" && row(benP.id).linked === false && row(annP.id).linked === true, "dates someone said they're free show when nothing else is on");
    ok((await json(await a(`/api/spaces/${slug}/workshop-crew?from=2099-05-06&weeks=4`))).canEditDay === true, "managers can change the day from the grid");
  } finally {
    if (made.plans.length) { await db.crewPlanPick.deleteMany({ where: { planId: { in: made.plans } } }).catch(() => {}); await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {}); }
    if (made.jobs.length) await db.job.deleteMany({ where: { id: { in: made.jobs } } }).catch(() => {});
    if (made.entity) {
      await db.setting.deleteMany({ where: { key: `workshopDay:${made.entity.id}` } }).catch(() => {});
      await db.staffProfile.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
    if (made.crew.length) await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
  }
});
