import { run } from "./lib.mjs";
import { infoPack, inPack, packDates, packFileName, shiftTimes } from "../lib/crewInfoPackCore.ts";

// Replacing TeamTrack, stage 2d (7 Dec 2026): the crew info pack. One pack per booking: the job, where
// and who to ask, the schedule (splits and overnights), booked crew only, hotels we've booked, kit.
// Sending it moves Confirmed to Sheet sent and logs it; it's on someone's link once they're booked.
// Own test data (example.test), removed at the end. Sends no real email.
export default () => run("crew-info-pack", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , , admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(shiftTimes({ call: "08:00", end: "18:00", split: null }) === "08:00–18:00", "a day's call and finish");
  ok(shiftTimes({ call: "08:00", end: "12:00", split: { call: "19:00", end: "23:00" } }) === "08:00–12:00, then 19:00–23:00", "a split shift");
  ok(shiftTimes({ call: "22:00", end: "06:00", split: null }) === "22:00–06:00 (overnight)" && shiftTimes({ call: null, end: null, split: null }) === "Times to follow", "overnight, and times to follow");
  ok(packDates([]) === "Dates to follow" && packDates(["2099-05-05", "2099-05-04"]) === "4 May 2099 to 5 May 2099" && packDates(["2099-05-04"]) === "4 May 2099", "the dates");
  ok(inPack("confirmed") && inPack("sheet_sent") && inPack("times_confirmed") && !inPack("pencil") && !inPack("quote") && !inPack("declined"), "booked people only");
  const cell = (o = {}) => ({ count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null, ...o });
  const content = {
    days: [{ id: "d1", date: "2099-05-04", label: "Get-in" }, { id: "d2", date: "2099-05-05", label: "Get-out" }, { id: "d3", date: null, label: "Spare" }],
    roles: [{ id: "cc", role: "Crew Chief", type: "freelancer", kit: null }, { id: "lx", role: "LX", type: "crew", kit: "Torch, multitool" }, { id: "sd", role: "Sound", type: "freelancer", kit: "Headphones" }],
    cells: { "cc:d1": cell({ count: 1 }), "lx:d1": cell({ notes: "Truck at 07:30" }), "lx:d2": cell({ call: "22:00", end: "04:00" }), "sd:d3": cell({ count: 0 }) },
  };
  const pick = (name, roleId, dayIds, status, hotel = "none", hotelNote = null) => ({ name, roleId, dayIds, status, hotel, hotelNote });
  const p = infoPack({
    name: "ZZ Pack job", number: "J-99-0001", status: "confirmed", company: "PSG", companyPhone: "0100", where: "Theatre, Town", pm: { name: "Pat", phone: "0700" },
    chief: { name: "Cath", phone: "0711" }, wear: "Blacks", notes: "Park round the back", content,
    picks: [pick("Cath", "cc", ["d1"], "confirmed"), pick("Bob", "lx", ["d1", "d2"], "sheet_sent", "booked", "Premier Inn, 2 nights"), pick("Al", "lx", ["d1"], "pencil", "booked"), pick("Dee", "lx", ["d2"], "declined")],
  });
  ok(p.days.length === 2 && p.days[0].shifts.length === 2 && p.days[1].shifts[0].night && p.days[1].shifts[0].times.includes("overnight"), "days with work, each role's shift, the overnight marked");
  ok(p.days[0].shifts[1].people.join() === "Bob" && p.days[0].shifts[1].notes === "Truck at 07:30", "who's on each shift (booked only) and the cell's notes");
  ok(p.crew.map(c => `${c.name}/${c.role}`).join() === "Cath/Crew Chief,Bob/LX" && p.crew[1].days === "Mon 4 May, Tue 5 May", "the crew list in role order, with days; pencils and declines left out");
  ok(p.hotels.length === 1 && p.hotels[0].name === "Bob" && p.hotels[0].note === "Premier Inn, 2 nights", "hotels we've booked, booked people only");
  ok(p.kit.length === 1 && p.kit[0].role === "LX", "kit for the roles that are working");
  ok(p.dates === "4 May 2099 to 5 May 2099" && !p.cancelled && !JSON.stringify(p).includes("@"), "the dates; no emails");
  ok(packFileName({ title: "A/B: show", number: "J-1" }) === "Crew info pack - J-1 - A-B- show.pdf", "a safe file name");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const made = { plans: [], crew: [] };
  try {
    const a = await login(admin.email), f = await login(free.email);
    const mk = data => db.crew.create({ data: { worksFor: "psg", ...data } }).then(c => (made.crew.push(c.id), c));
    const cBob = await mk({ name: "ZZ Pack Bob", discipline: "LX", workerType: "freelancer", email: "pack-bob@example.test", phone: "07000 000001" });
    const cAl = await mk({ name: "ZZ Pack Al", discipline: "LX", workerType: "freelancer", email: "pack-al@example.test", phone: "07000 000002" });
    const plan = await db.crewPlan.create({ data: { name: "ZZ Pack job", wear: "Blacks", content: JSON.stringify(content) } });
    made.plans.push(plan.id);
    const tok = n => `zzpack${n}${Date.now()}abcdefghijkl`;
    const kBob = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "lx", crewId: cBob.id, dayIds: JSON.stringify(["d1", "d2"]), status: "confirmed", hotel: "booked", hotelNote: "Premier Inn", token: tok(1) } });
    const kAl = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "lx", crewId: cAl.id, dayIds: JSON.stringify(["d1"]), status: "pencil", token: tok(2) } });

    ok((await f(`/api/crew/plans/${plan.id}/pack`)).status === 403, "freelancers can't get a booking's pack");
    const d = await json(await a(`/api/crew/plans/${plan.id}/pack`));
    ok(d.title === "ZZ Pack job" && d.crew?.length === 1 && d.crew[0].name === "ZZ Pack Bob" && d.hotels?.[0]?.note === "Premier Inn", "the booking's pack: booked crew and hotels");
    ok(!JSON.stringify(d).includes("07000") && !JSON.stringify(d).includes("example.test"), "no crew phone numbers or emails in the pack");

    const pdf = `data:application/pdf;base64,${Buffer.from(`%PDF-1.3\n${"x".repeat(200)}`).toString("base64")}`;
    ok((await a(`/api/crew/plans/${plan.id}/pack`, { method: "POST", body: JSON.stringify({ pickIds: [kBob.id], pdf: "nonsense" }) })).status === 400, "a PDF that didn't come through is refused");
    ok((await a(`/api/crew/plans/${plan.id}/pack`, { method: "POST", body: JSON.stringify({ pickIds: [], pdf }) })).status === 400, "nobody ticked is refused");
    const s = await json(await a(`/api/crew/plans/${plan.id}/pack`, { method: "POST", body: JSON.stringify({ pickIds: [kBob.id, kAl.id], pdf }) }));
    ok(s.sent?.length === 1 && s.sent[0].id === kBob.id && s.skipped?.join() === "ZZ Pack Al", "sent to the booked person; the pencil skipped");
    ok((await db.crewPlanPick.findUnique({ where: { id: kBob.id } })).status === "sheet_sent" && (await db.crewPlanPick.findUnique({ where: { id: kAl.id } })).status === "pencil", "Confirmed moves to Sheet sent");
    ok(s.messages?.some(m => m.kind === "sheet" && m.subject.startsWith("Crew info pack: ZZ Pack job")), "it's in the sent log");

    // Their link
    ok((await anon(`/api/crew-booking/${kBob.token}/pack`)).status === 200, "the pack is on a booked person's link");
    ok((await anon(`/api/crew-booking/${kAl.token}/pack`)).status === 404, "not on a pencil's link");
    await db.crewPlan.update({ where: { id: plan.id }, data: { status: "cancelled" } });
    ok((await anon(`/api/crew-booking/${kBob.token}/pack`)).status === 404, "not once the job is cancelled");
    ok((await a(`/api/crew/plans/${plan.id}/pack`, { method: "POST", body: JSON.stringify({ pickIds: [kBob.id], pdf }) })).status === 409, "a cancelled booking can't send it");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Pack job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
  }
});
