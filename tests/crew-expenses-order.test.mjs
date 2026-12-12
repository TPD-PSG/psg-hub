import crypto from "crypto";
import { run } from "./lib.mjs";

// Crew expenses dragged into order within their job (12 Dec 2026, Toby): the order is saved on each claim
// and the list (and so the expenses sheet) follows it; new claims go after the ordered ones. Own made-up
// crew and claims (ZZ names), removed at the end.
export default () => run("crew-expenses-order", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const project = `ZZ${tag}`.slice(0, 12).toUpperCase();
  let crewId = null;
  try {
    const crew = await db.crew.create({ data: { name: `ZZ Order Person ${tag}`, discipline: "ZZ Rigger", workerType: "crew" } });
    crewId = crew.id;
    const mk = (d, n) => db.crewExpense.create({ data: { crewId, kind: "other", description: `ZZ ${d} ${tag}`, amount: n, flexNumber: project, status: "approved", source: "staff" } });
    const one = await mk("one", 1), two = await mk("two", 2), three = await mk("three", 3);
    const group = async () => (await json(await a(`/api/crew-expenses?show=all&q=${encodeURIComponent(tag)}`))).groups?.find(g => g.project === project)?.items.map(i => i.id) ?? [];
    const start = await group();
    ok(start.length === 3, "the job's three claims are listed");
    let r = await a("/api/crew-expenses/order", { method: "POST", body: JSON.stringify({ ids: [two.id, three.id, one.id] }) });
    ok(r.ok && JSON.stringify(await group()) === JSON.stringify([two.id, three.id, one.id]), "dragged into order, they stay in that order");
    const four = await mk("four", 4);
    ok((await group())[3] === four.id, "a new claim goes after the ordered ones");
    ok((await a("/api/crew-expenses/order", { method: "POST", body: JSON.stringify({ ids: [one.id, one.id] }) })).status === 400, "the same claim twice is refused");
    ok((await a("/api/crew-expenses/order", { method: "POST", body: JSON.stringify({ ids: [one.id, 99999999] }) })).status === 404, "a claim that's gone is refused");
    const f = await login(freelancer.email);
    r = await f("/api/crew-expenses/order", { method: "POST", body: JSON.stringify({ ids: [one.id, two.id] }) });
    ok(r.status >= 401 && (await db.crewExpense.findUnique({ where: { id: one.id } })).sortOrder === 2, "only people who check expenses can change the order");
  } finally {
    if (crewId) { await db.crewExpense.deleteMany({ where: { crewId } }).catch(() => {}); await db.crew.delete({ where: { id: crewId } }).catch(() => {}); }
  }
});
