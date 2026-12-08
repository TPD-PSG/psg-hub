import { run } from "./lib.mjs";
import { crewLineText, crewLineFields, crewLineFromRate, crewLineRun, crewQuantity, dayUnitsFor } from "../lib/crewLines.ts";

// Crew lines on a quote (5 Dec 2026): a hire's quote prices its crew as a role, people and days.
// Confirming the hire makes each crew line a crew job to fill; the charge then follows the job's
// places and rates (as quoted), not who's booked.
export default () => run("crew-lines", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(crewLineText("Lighting technician", 2, 3) === "Crew: 2 × Lighting technician, 3 days" && crewLineText("Rigger", 1, 1) === "Crew: 1 × Rigger, 1 day", "a crew line describes itself");
  ok(crewQuantity(2, 3) === 6 && crewQuantity(3, 1.5) === 4.5, "its quantity is people × days");
  ok("error" in crewLineFields({ crewRole: "", crewPeople: 1, crewDays: 1 }) && "error" in crewLineFields({ crewRole: "Rigger", crewPeople: 0, crewDays: 1 }) && "error" in crewLineFields({ crewRole: "Rigger", crewPeople: 1, crewDays: 1.3 }) && "error" in crewLineFields({ crewRole: "Rigger", crewPeople: 1, crewDays: 61 }), "it needs a role, at least one person, and whole or half days up to 60");
  const hr = crewLineFromRate({ role: "Follow spot", unit: "hour", hours: 10, payRate: 20, chargeRate: 30 });
  ok(hr.unitPrice === 300 && hr.unitCost === 200 && crewLineFromRate({ role: "Tech", unit: "day", hours: null, payRate: 180, chargeRate: 250 }).unitPrice === 250, "an hourly rate is turned into a day's charge and pay");
  const run3 = crewLineRun("2099-07-01", 2.5);
  ok(crewLineRun("2099-07-01", 1) === null && run3.length === 3 && run3[2].date === "2099-07-03" && run3[2].days === 0.5 && run3[0].label === "Day 1", "over more than a day, it works a run of days from its first day");

  // Days charged for each day and what they're doing (8 Dec 2026)
  ok(dayUnitsFor(4) === 0.5 && dayUnitsFor(5) === 0.5 && dayUnitsFor(8) === 1 && dayUnitsFor(10) === 1 && dayUnitsFor(12) === 1.5 && dayUnitsFor(16) === 2 && dayUnitsFor(null) === 1, "days charged come from the hours: up to 5 is ½, up to 10 is 1, up to 15 is 1½");
  ok(crewQuantity(2, 1, 0.5) === 1 && crewQuantity(3, 2, 1.5) === 9 && crewQuantity(2, 3, null) === 6, "the quantity is people × days × days charged each");
  const half = crewLineFields({ crewRole: "Rigger", crewPeople: 2, crewDays: 1, crewStart: "08:00", crewEnd: "12:00", crewDayUnits: "0.5", crewActivity: "  Load   in " });
  ok(half.units === 0.5 && half.activity === "Load in" && crewLineFields({ crewRole: "Rigger", crewDayUnits: 1 }).units === null && crewLineFields({ crewRole: "Rigger", crewUnit: "hour", crewStart: "08:00", crewEnd: "12:00", crewDayUnits: 0.5 }).units === null, "days charged are kept (1 as blank, none by the hour), and what they're doing is tidied");
  ok("error" in crewLineFields({ crewRole: "Rigger", crewDayUnits: 0.3 }) && "error" in crewLineFields({ crewRole: "Rigger", crewDayUnits: 4 }), "days charged are half days from ½ to 3");
  ok(crewLineText("Rigger", 2, 1, 4, 0.5, "Load in") === "Crew: 2 × Rigger, 1 day of 4 hours (half a day each) · Load in" && crewLineText("Rigger", 2, 1, 12, 1.5) === "Crew: 2 × Rigger, 1 day of 12 hours (1.5 days each)", "the line says how it's charged and what they're doing");

  // ── On a hire ──────────────────────────────────────────────────────────────
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  const crewIds = [];
  try {
    entity = await db.entity.create({ data: { name: "Crew lines co", slug: "rentals-crewlines", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-crewlines/rentals";
    const base = { title: "Product launch", outDate: "2099-07-01", returnDate: "2099-07-05" };
    ok((await send(m, `${S}/hires`, "POST", { ...base, charges: [{ crewRole: "Rigger", crewPeople: 0, crewDays: 1, unitPrice: 200 }] })).status === 400, "a bad crew line isn't saved");

    let r = await send(m, `${S}/hires`, "POST", { ...base,
      sections: [{ name: "Stage" }, { name: "Foyer", outDate: "2099-07-03", returnDate: "2099-07-04" }],
      charges: [
        { crewRole: "Lighting technician", crewPeople: 2, crewDays: 3, unitPrice: 250, unitCost: 180, section: 0, description: "ignored", quantity: 99 },
        { crewRole: "Stagehand", crewPeople: 3, crewDays: 1, unitPrice: 150, unitCost: 110, section: 1 },
        { description: "Delivery", quantity: 1, unitPrice: 120 },
        { crewRole: "Follow spot", crewPeople: 2, crewDays: 1, crewDate: "2099-07-02", crewStart: "18:00", crewEnd: "22:00", crewDayUnits: 0.5, crewActivity: "Performance", unitPrice: 200, unitCost: 160 },
      ] });
    const hire = await json(r);
    const fs = hire.charges?.find(c => c.crewRole === "Follow spot");
    ok(fs && fs.quantity === 1 && fs.crewDayUnits === 0.5 && fs.crewActivity === "Performance", "a half-day line: 2 people × 1 day × ½, with what they're doing");
    ok(r.status === 201, "a quote with crew lines saves");
    const c0 = hire.charges.find(c => c.crewRole === "Lighting technician");
    ok(c0 && c0.description === "Crew: 2 × Lighting technician, 3 days" && c0.quantity === 6 && c0.crewPeople === 2 && c0.crewDays === 3, "the crew line writes its own description and quantity");
    ok(hire.totals.charges === 6 * 250 + 3 * 150 + 120 + 200 && hire.totals.cost === 6 * 180 + 3 * 110 + 160, "the quoted crew is in the quote's total and its cost");
    ok((await db.crewJob.count({ where: { hireId: hire.id } })) === 0, "a quote has no crew jobs yet");
    ok((await send(f, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" })).status >= 403, "freelancers can't confirm it");

    // Confirmed: each crew line becomes a crew job
    r = await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" });
    let g = await json(r);
    ok(r.status === 200 && g.crewMade === 3, "confirming makes the crew lines into crew jobs");
    const jobs = await db.crewJob.findMany({ where: { hireId: hire.id }, include: { charge: true }, orderBy: { id: "asc" } });
    const lx = jobs.find(j => j.role === "Lighting technician"), sh = jobs.find(j => j.role === "Stagehand");
    const runLx = JSON.parse(lx.runDays ?? "[]");
    ok(lx.places === 2 && lx.payRate === 180 && lx.payUnit === "day" && lx.chargeRate === 250 && runLx.length === 3 && runLx[0].date === "2099-07-01" && lx.charge?.crewRole === "Lighting technician", "a 3-day line: 2 places, a run from the hire's first day, paid and charged by the day");
    ok(sh.runDays === null && sh.date.toISOString().startsWith("2099-07-03") && sh.places === 3 && sh.sectionId != null && sh.sectionId !== lx.sectionId, "a 1-day line in a section with its own dates is one day, the section's first, in its section");
    const fsJob = jobs.find(j => j.role === "Follow spot"), fsRun = JSON.parse(fsJob?.runDays ?? "[]");
    ok(fsJob && fsRun.length === 1 && fsRun[0].days === 0.5 && fsRun[0].date === "2099-07-02" && fsJob.payRate === 160 && fsJob.notes === "Performance", "the half-day line's job is a half day (paid half), with what they're doing in its notes");
    ok(g.charges.filter(c => c.crewRole).every(c => c.crewJobId) && g.totals.charges === 6 * 250 + 3 * 150 + 120 + 200, "the quoted charges stay, now linked to their jobs");

    // Saving again doesn't make them twice; the form (which leaves linked crew charges out) keeps them
    r = await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { charges: [{ description: "Delivery", quantity: 1, unitPrice: 120 }] });
    g = await json(r);
    ok(g.crewMade === 0 && (await db.crewJob.count({ where: { hireId: hire.id } })) === 3 && g.charges.filter(c => c.crewRole).length === 3, "saving again leaves the jobs and their charges alone");

    // A crew line added to a confirmed hire becomes a job when saved
    r = await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { charges: [{ description: "Delivery", quantity: 1, unitPrice: 120 }, { crewRole: "Sound No.1", crewPeople: 1, crewDays: 2, unitPrice: 300, unitCost: 220 }] });
    g = await json(r);
    ok(g.crewMade === 1 && (await db.crewJob.count({ where: { hireId: hire.id } })) === 4, "a crew line added once it's confirmed becomes a job straight away");

    // Booking doesn't change the quoted charge; changing the job's places does
    const ann = await db.crew.create({ data: { name: "Ann Lines", discipline: "Electrician", email: "ann.lines@example.test" } });
    crewIds.push(ann.id);
    r = await send(m, `/api/crew-jobs/${lx.id}/offers`, "POST", { crewIds: [ann.id] });
    const offer = await db.crewOffer.findFirst({ where: { jobId: lx.id, crewId: ann.id } });
    await send(m, `/api/crew-offers/${offer.id}`, "PATCH", { action: "book", tell: false });
    let ch = await db.rentalHireCharge.findFirst({ where: { crewJobId: lx.id } });
    ok(ch && ch.quantity === 6 && ch.unitPrice === 250, "booking one person leaves the quoted 2 people × 3 days as it is");
    const list = await json(await m(`/api/crew-jobs?hireId=${hire.id}`));
    ok(list.jobs.find(j => j.id === lx.id).summary.chargeTotal === 750, "the job's charge for those booked counts each day of the run (£250 × 3)");
    r = await send(m, `/api/crew-jobs/${lx.id}`, "PATCH", { places: 3, chargeRate: 260 });
    ch = await db.rentalHireCharge.findFirst({ where: { crewJobId: lx.id } });
    ok(r.status === 200 && ch.quantity === 9 && ch.unitPrice === 260 && ch.description === "Crew: 3 × Lighting technician, 3 days", "changing the job's places or charge updates the quoted line");

    // Removing a job keeps its price on the hire, as a plain charge
    r = await send(m, `/api/crew-jobs/${sh.id}`, "DELETE");
    const kept = await db.rentalHireCharge.findFirst({ where: { hireId: hire.id, description: "Crew: 3 × Stagehand, 1 day" } });
    ok(r.status === 200 && kept && kept.crewJobId === null && kept.crewRole === null && kept.quantity === 3, "removing a crew job leaves its quoted price as a plain charge");
    g = await json(await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { notes: "saved again" }));
    ok(g.crewMade === 0 && (await db.crewJob.count({ where: { hireId: hire.id, role: "Stagehand" } })) === 0, "…which doesn't come back as a job");

    // Duplicating: the crew lines come back as crew lines, not as jobs
    r = await send(m, `/api/rentals/hires/${hire.id}/duplicate`, "POST", { outDate: "2099-08-01" });
    const copy = await json(r);
    ok(r.status === 201 && copy.charges.filter(c => c.crewRole && !c.crewJobId).length === 3 && copy.charges.some(c => c.crewRole === "Follow spot" && c.crewDayUnits === 0.5 && c.crewActivity === "Performance") && (await db.crewJob.count({ where: { hireId: copy.id } })) === 0, "a copy has the crew lines on its quote, and no jobs until it's confirmed");
  } finally {
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
