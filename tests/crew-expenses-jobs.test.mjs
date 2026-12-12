import crypto from "crypto";
import { run } from "./lib.mjs";

// Adding a crew expense by hand: the job is picked from a list (12 Dec 2026, Toby). Crew jobs and hires
// from the last six months on, and shows with a job number; picking one links the claim to it, so it goes
// on that job's bill. Own made-up company, crew and job (ZZ names), removed at the end.
export default () => run("crew-expenses-jobs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, crew: null };
  try {
    const ent = await db.entity.create({ data: { name: `ZZ Jobs co ${tag}`, slug: `zz-jobs-${tag}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = ent.id;
    const soon = new Date(Date.now() + 5 * 86_400_000);
    const mk = (title, status, kind = "crew", out = soon) => db.rentalHire.create({ data: { entityId: ent.id, number: `ZZ-${title}-${tag}`, title: `ZZ ${title} ${tag}`, kind, status, outDate: out, returnDate: out } });
    const live = await mk("Live", "confirmed");
    const quote = await mk("Quote", "quote");
    const old = await mk("Old", "returned", "crew", new Date("2020-01-01"));
    const kit = await mk("Kit", "out", "hire");
    const crew = await db.crew.create({ data: { name: `ZZ Jobs Person ${tag}`, discipline: "ZZ Rigger", workerType: "crew" } });
    made.crew = crew.id;

    const list = await json(await a("/api/crew-expenses/jobs"));
    const ids = (list.hires ?? []).map(h => h.id);
    ok(ids.includes(live.id) && ids.includes(kit.id), "confirmed crew jobs and hires are listed");
    ok(!ids.includes(quote.id) && !ids.includes(old.id), "…quotes and jobs over six months ago aren't");
    const row = list.hires.find(h => h.id === live.id);
    ok(row.project === live.number && row.crew === true && list.hires.find(h => h.id === kit.id).crew === false, "each shows its job number, and crew jobs are told apart from hires");
    ok(Array.isArray(list.shows), "shows with a job number are listed too");
    const f = await login(freelancer.email);
    ok((await f("/api/crew-expenses/jobs")).status >= 401, "only people who check expenses see the list");

    const claim = { crewId: crew.id, kind: "mileage", fromPlace: "ZZ Home", toPlace: "ZZ Venue", miles: 10, returnTrip: true, date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), source: "staff" };
    let r = await a("/api/crew-expenses", { method: "POST", body: JSON.stringify({ ...claim, hireId: live.id }) });
    const e = await json(r);
    const saved = await db.crewExpense.findFirst({ where: { crewId: crew.id } });
    ok(r.status === 201 && saved?.hireId === live.id && e.project === live.number, "picking a job links the claim to it, under its job number");
    r = await a("/api/crew-expenses", { method: "POST", body: JSON.stringify({ ...claim, hireId: 99999999 }) });
    ok(r.status === 400, "a job that doesn't exist is refused");
    r = await a("/api/crew-expenses", { method: "POST", body: JSON.stringify({ ...claim }) });
    ok(r.status === 400, "with no booking, job or number, it asks for one");
    r = await a("/api/crew-expenses", { method: "POST", body: JSON.stringify({ ...claim, flexNumber: "26-9999" }) });
    ok(r.status === 201 && (await json(r)).project === "26-9999", "a job that isn't listed can still be typed");
  } finally {
    if (made.crew) { await db.crewExpense.deleteMany({ where: { crewId: made.crew } }).catch(() => {}); await db.crew.delete({ where: { id: made.crew } }).catch(() => {}); }
    if (made.entity) { await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {}); await db.entity.delete({ where: { id: made.entity } }).catch(() => {}); }
  }
});
