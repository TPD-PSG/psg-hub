import { run } from "./lib.mjs";
import { cleanFree, answerWords, readFree } from "../lib/crewAvailCore.ts";

// Availability checks from a crew booking (8 Dec 2026, Toby): tick people who do a role and ask if
// they're free; they answer day by day from a private link; the PM is told and the picker shows it.
// Own test data, removed at the end. No email is sent from tests.
export default () => run("crew-availability", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(JSON.stringify(cleanFree(["d1", "d2", "d3"], ["d3", "zz", "d1"]).data) === '["d1","d3"]', "only days they were asked about, in order");
  ok("error" in cleanFree(["d1"], "d1") && cleanFree(["d1"], []).data.length === 0, "an answer is a list of days (none is fine)");
  ok(readFree(null) === null && readFree("[]").length === 0, "no answer yet is different from can't do any");
  const content0 = { days: [{ id: "d1", date: "2099-11-08", label: "" }, { id: "d2", date: "2099-11-09", label: "" }], roles: [], cells: {} };
  const w = iso => iso;
  ok(answerWords(content0, ["d1", "d2"], null, w) === "Asked, no answer yet" && answerWords(content0, ["d1", "d2"], [], w) === "Can't do any of the days"
    && answerWords(content0, ["d1", "d2"], ["d1", "d2"], w) === "Free all 2 days" && answerWords(content0, ["d1", "d2"], ["d2"], w) === "Free 2099-11-09", "answers in words");

  // ── On a booking ────────────────────────────────────────────────────────
  const [, client, , admin] = users;
  const a = await login(admin.email), c = await login(client.email);
  const json = r => r.json().catch(() => ({}));
  const post = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body) });
  const tag = Date.now().toString(36);
  const made = { plans: [], crew: [] };
  try {
    const content = { days: [{ id: "d1", date: "2099-11-08", label: "" }, { id: "d2", date: "2099-11-09", label: "" }, { id: "d3", date: "2099-11-10", label: "" }], roles: [{ id: "r1", role: "ZZ Avail LX", type: "freelancer", kit: null }], cells: { "r1:d1": { count: 2, call: "08:00", end: "18:00" }, "r1:d2": { count: 2, call: "09:00", end: "17:00" } } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ Avail job ${tag}`, status: "confirmed", content: JSON.stringify(content), pmId: admin.id } });
    made.plans.push(plan.id);
    for (const n of ["A", "B", "C"]) made.crew.push((await db.crew.create({ data: { name: `ZZ Avail ${n} ${tag}`, discipline: "LX", worksFor: "psg", workerType: "freelancer", email: `avail-${n.toLowerCase()}-${tag}@example.test` } })).id);
    const other = await db.crew.create({ data: { name: `ZZ Avail Other ${tag}`, discipline: "LX", worksFor: "other", workerType: "freelancer" } });
    made.crew.push(other.id);
    const P = `/api/crew/plans/${plan.id}/availability`;

    ok((await post(c, P, { roleId: "r1", crewIds: [made.crew[0]] })).status >= 401, "a client login can't ask people");
    ok((await post(a, P, { roleId: "r1", crewIds: [] })).status === 400 && (await post(a, P, { roleId: "nope", crewIds: [made.crew[0]] })).status === 400, "needs people ticked and a role on the plan");
    ok((await post(a, P, { roleId: "r1", crewIds: [other.id] })).status === 400, "only people in the crew directory");
    let r = await post(a, P, { roleId: "r1", crewIds: made.crew.slice(0, 3), note: "Load-in both days" });
    let d = await json(r);
    ok(r.ok && d.asked?.length === 3 && d.asked.every(x => x.channel === "none"), "three people asked (no email set up locally, so reached by nothing)");
    const asks = await db.crewAvailAsk.findMany({ where: { planId: plan.id }, orderBy: { crewId: "asc" } });
    ok(asks.length === 3 && asks.every(x => x.dayIds === '["d1","d2"]' && x.freeDayIds === null), "each is asked about the role's days only");
    ok((await db.crewPlanMessage.count({ where: { planId: plan.id, kind: "availability" } })) === 3, "each ask goes in the sent log");

    // Their link
    const L = t => `/api/crew-availability/${t}`;
    const view = await json(await anon(L(asks[0].token)));
    ok(view.canAnswer && view.job.role === "ZZ Avail LX" && view.job.days.length === 2 && view.job.days[0].line.includes("08:00") && !JSON.stringify(view).includes("rate"), "their link shows the role, days and times, no rates");
    ok((await anon(L("not-a-real-token-at-all-xx"))).status === 404, "a wrong link shows nothing");
    r = await anon(L(asks[0].token), { method: "POST", body: JSON.stringify({ freeDayIds: ["d2", "d3"], note: "Can't do Sunday" }) });
    d = await json(r);
    const saved = await db.crewAvailAsk.findUnique({ where: { id: asks[0].id } });
    ok(r.ok && saved.freeDayIds === '["d2"]' && saved.note === "Can't do Sunday" && saved.answeredAt && d.answered.startsWith("Free "), "they tick the days they can do (only days asked)");
    await anon(L(asks[1].token), { method: "POST", body: JSON.stringify({ freeDayIds: [] }) });
    const told = await db.notification.findFirst({ where: { userId: admin.id, kind: "crew_booking_answered", title: { contains: `ZZ Avail A ${tag}` } } });
    ok(told && told.link === `/crew/bookings/${plan.id}#people` && told.body === "Can't do Sunday", "the PM is told, with their note");

    // The picker
    const list = await json(await a(`/api/crew/plans/${plan.id}/candidates?roleId=r1`));
    const by = id => list.people.find(p => p.kind === "crew" && p.id === id);
    ok(by(made.crew[0])?.avail?.free?.join() === "2099-11-09" && by(made.crew[1])?.avail?.free?.length === 0 && by(made.crew[2])?.avail?.free === null, "the picker shows what each said, or no answer yet");
    const idx = id => list.people.findIndex(p => p.kind === "crew" && p.id === id);
    ok(idx(made.crew[1]) > idx(made.crew[0]), "someone who can't do any goes below people who can");

    // Asking again clears their answer
    await post(a, P, { roleId: "r1", crewIds: [made.crew[0]] });
    const again = await db.crewAvailAsk.findUnique({ where: { id: asks[0].id } });
    ok(again.freeDayIds === null && again.answeredAt === null && again.token === asks[0].token, "asking again clears the answer and keeps their link");

    // A cancelled job can't be answered
    await db.crewPlan.update({ where: { id: plan.id }, data: { status: "cancelled" } });
    ok((await anon(L(asks[2].token), { method: "POST", body: JSON.stringify({ freeDayIds: ["d1"] }) })).status === 409, "a cancelled job can't be answered");
    ok((await anon(`/crew-availability/${asks[2].token}`)).status === 200, "the answer page opens without a login");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: `ZZ Avail` } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
  }
});
