import crypto from "crypto";
import { run } from "./lib.mjs";
import { mergeQuoteIntoPlan, fromCrewLines, cellKey } from "../lib/crewPlanCore.ts";

// Crew quote → Crew bookings before it's confirmed (11 Dec 2026, Toby): Send to Crew bookings starts the
// booking at Quote to pencil people; the booking follows the quote's changes quietly (a role and day someone
// is still on stays, flagged); confirming the quote sets the booking to Confirmed; cancelling it cancels the
// booking. Nobody is sent anything. Own made-up company, crew and quotes (ZZ names), removed at the end.
export default () => run("crew-quote-booking-sync", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The merge ─────────────────────────────────────────────────────────────
  const before = fromCrewLines([{ role: "Rigger", people: 2, days: 2, first: "2099-08-01", call: "08:00", end: "18:00" }]);
  const r1 = before.roles[0], d1 = before.days[0], d2 = before.days[1];
  before.cells[cellKey(r1.id, d1.id)].notes = "Bring harness";
  const quote = fromCrewLines([{ role: "rigger", people: 3, days: 1, first: "2099-08-01", call: "07:00", end: "17:00" }, { role: "Sound", people: 1, days: 1, first: "2099-08-03" }]);
  let m = mergeQuoteIntoPlan(before, quote, []);
  const c1 = m.content.cells[cellKey(r1.id, d1.id)];
  ok(m.content.roles.some(r => r.id === r1.id) && m.content.days.some(d => d.id === d1.id) && c1?.count === 3 && c1.call === "07:00" && c1.notes === "Bring harness", "the same role and date keep their ids (and people); the quote's numbers and times come over; notes stay");
  ok(!m.content.days.some(d => d.id === d2.id) && m.content.roles.some(r => r.role === "Sound") && m.content.days.some(d => d.date === "2099-08-03") && !m.gone.length, "a day taken off with nobody on it goes; a new role and day are added");
  m = mergeQuoteIntoPlan(before, quote, [{ roleId: r1.id, dayIds: [d1.id, d2.id] }]);
  ok(m.content.days.some(d => d.id === d2.id) && m.content.cells[cellKey(r1.id, d2.id)] && m.gone.length === 1 && m.gone[0].role === "Rigger" && m.gone[0].date === "2099-08-02", "a day taken off with someone on it stays, and is flagged");

  // ── On a crew quote ───────────────────────────────────────────────────────
  const [, , , admin] = users;
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const send = (url, method, body) => a(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, crew: null };
  try {
    const ent = await db.entity.create({ data: { name: `ZZ Sync co ${tag}`, slug: `zz-sync-${tag}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = ent.id;
    const line = (date, people = 2, start = "08:00") => ({ crewRole: "ZZ Rigger", crewPeople: people, crewDays: 1, crewDate: date, crewStart: start, crewEnd: "18:00", crewDayUnits: 1, unitPrice: 250 });
    const S = `/api/spaces/${ent.slug}/rentals`;
    const hr = await send(`${S}/hires`, "POST", { title: `ZZ Sync job ${tag}`, kind: "crew", outDate: "2099-08-01", returnDate: "2099-08-02", charges: [line("2099-08-01"), line("2099-08-02")] });
    const hire = await json(hr);
    ok(Number.isInteger(hire.id) && hire.status === "quote", "a crew quote is saved");
    let r = await send(`/api/rentals/hires/${hire.id}/crew-booking`, "POST");
    const { bookingId } = await json(r);
    let plan = await db.crewPlan.findUnique({ where: { id: bookingId ?? 0 } });
    ok(r.ok && plan?.status === "quote" && plan.hireId === hire.id && JSON.parse(plan.content).days.length === 2, "Send to Crew bookings starts its booking at Quote before it's confirmed");
    r = await send(`/api/rentals/hires/${hire.id}/crew-booking`, "POST");
    ok(r.ok && (await json(r)).bookingId === bookingId && (await db.crewPlan.count({ where: { hireId: hire.id } })) === 1, "…pressing it again gives the same booking");

    // Someone pencilled on the second day
    const c = JSON.parse(plan.content), role = c.roles[0], day2 = c.days.find(d => d.date === "2099-08-02");
    const crew = await db.crew.create({ data: { name: `ZZ Sync Person ${tag}`, discipline: "ZZ Rigger", workerType: "crew" } });
    made.crew = crew.id;
    await db.crewPlanPick.create({ data: { planId: bookingId, roleId: role.id, crewId: crew.id, dayIds: JSON.stringify([day2.id]), status: "pencil", token: crypto.randomBytes(12).toString("hex") } });

    // The quote changes: 3 people and a 07:00 call on day 1; day 2 taken off; day 3 added
    r = await send(`/api/rentals/hires/${hire.id}`, "PATCH", { outDate: "2099-08-01", returnDate: "2099-08-03", charges: [line("2099-08-01", 3, "07:00"), line("2099-08-03")] });
    plan = await db.crewPlan.findUnique({ where: { id: bookingId } });
    const after = JSON.parse(plan.content), cell1 = after.cells[cellKey(role.id, c.days[0].id)];
    ok(r.ok && cell1?.count === 3 && cell1.call === "07:00" && after.days.some(d => d.date === "2099-08-03"), "the quote's changes come over to the booking");
    ok(after.days.some(d => d.id === day2.id) && JSON.parse(plan.quoteGaps ?? "[]")[0]?.date === "2099-08-02", "…the day taken off stays while someone's pencilled on it, flagged");
    const g = await json(await a(`/api/crew/plans/${bookingId}`));
    ok(g.plan?.quoteGaps?.length === 1, "the booking shows the flag");
    const h = await json(await a(`/api/rentals/hires/${hire.id}`));
    ok(h.crewPlans?.[0]?.id === bookingId && h.crewPlans[0].quoteGaps, "the quote shows its booking and the flag");
    ok((await db.crewPlanPick.findFirst({ where: { planId: bookingId } }))?.status === "pencil", "…and nobody is let go");

    // Confirming the quote confirms the booking
    r = await send(`/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" });
    const conf = await json(r);
    ok(r.ok && conf.bookingId === bookingId && conf.bookingConfirmed === true && (await db.crewPlan.findUnique({ where: { id: bookingId } }))?.status === "confirmed" && (await db.crewPlan.count({ where: { hireId: hire.id } })) === 1, "confirming the quote sets its booking to Confirmed (no second booking)");

    // Cancelling the job cancels the booking
    await db.crewPlanPick.deleteMany({ where: { planId: bookingId } });
    r = await send(`/api/rentals/hires/${hire.id}`, "PATCH", { status: "cancelled" });
    ok(r.ok && (await db.crewPlan.findUnique({ where: { id: bookingId } }))?.status === "cancelled", "cancelling the job cancels its booking");

    // Crew jobs move along by date (12 Dec 2026): nobody marks them out or back
    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const job = async (from, to) => {
      const j = await json(await send(`${S}/hires`, "POST", { title: `ZZ Sync dated ${tag}`, kind: "crew", outDate: from, returnDate: to, charges: [line(from)] }));
      return (await json(await send(`/api/rentals/hires/${j.id}`, "PATCH", { status: "confirmed" }))).status;
    };
    ok(await job(iso(0), iso(1)) === "out", "a crew job confirmed on its first day goes straight to Out");
    ok(await job(iso(-5), iso(-3)) === "returned", "…one whose last day has passed is Done (returned)");
    ok((await db.notification.count({ where: { userId: admin.id, kind: "crew_job_done", title: { contains: `ZZ Sync dated ${tag}` } } })) === 1, "…and whoever set it up is asked to flag it ready to invoice");
    const list = await json(await a(`/api/spaces/${ent.slug}/rentals`));
    ok(list.hires?.some(x => x.title === `ZZ Sync dated ${tag}` && x.status === "returned" && x.invoiceFlagged === false), "the hires list knows it isn't flagged yet");
    // Done long ago and not yet flagged: still on the list, however old; flagged, it drops off after 30 days
    const oldJob = await json(await send(`${S}/hires`, "POST", { title: `ZZ Sync old ${tag}`, clientName: `ZZ Example Client ${tag}`, feesFirst: false, kind: "crew", outDate: iso(-60), returnDate: iso(-58), charges: [line(iso(-60))] }));
    await send(`/api/rentals/hires/${oldJob.id}`, "PATCH", { status: "confirmed" });
    let l2 = await json(await a(`/api/spaces/${ent.slug}/rentals`));
    ok(l2.hires?.some(x => x.id === oldJob.id && x.status === "returned"), "a crew job done two months ago stays on the list until it's sent to invoice");
    const fr = await send(`/api/rentals/hires/${oldJob.id}/flags`, "POST", { kind: "invoice" });
    l2 = await json(await a(`/api/spaces/${ent.slug}/rentals`));
    ok(!l2.hires?.some(x => x.id === oldJob.id), "…once flagged, it drops off like any old hire");
    ok(await job(iso(10), iso(11)) === "confirmed", "…and one still to come stays Confirmed");
  } finally {
    if (made.entity) {
      const plans = (await db.crewPlan.findMany({ where: { hire: { entityId: made.entity } }, select: { id: true } })).map(p => p.id);
      await db.purchaseOrder.deleteMany({ where: { crewPlanId: { in: plans } } }).catch(() => {});
      await db.crewPlanPick.deleteMany({ where: { planId: { in: plans } } }).catch(() => {});
      await db.crewPlan.deleteMany({ where: { id: { in: plans } } }).catch(() => {});
      await db.crewOffer.deleteMany({ where: { job: { hire: { entityId: made.entity } } } }).catch(() => {});
      await db.crewJob.deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.deleteMany({ where: { id: made.entity } }).catch(() => {});
      await db.notification.deleteMany({ where: { kind: { in: ["crew_job_done", "finance_flag"] }, OR: [{ title: { contains: `ZZ Sync dated ${tag}` } }, { title: { contains: `ZZ Sync old ${tag}` } }, { body: { contains: `ZZ Sync old ${tag}` } }] } }).catch(() => {});
    }
    if (made.crew) await db.crew.deleteMany({ where: { id: made.crew } }).catch(() => {});
  }
});
