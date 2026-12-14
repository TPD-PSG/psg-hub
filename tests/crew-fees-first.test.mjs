import crypto from "crypto";
import { run } from "./lib.mjs";

// Crew job fees before the job (12 Dec 2026, Toby): a client's credit terms ("pay before the job" or "on
// account", Finance set it; new clients pay first) say whether a crew job's fees are invoiced before it, and a
// job can be set differently. Confirming flags the fees to Finance; Finance mark them invoiced then paid; until
// paid the job and its booking warn (never block). After the job, only expenses and anything added since are
// left to invoice. Own made-up company, clients and jobs (ZZ names), removed at the end.
export default () => run("crew-fees-first", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, , admin] = users;
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, clients: [] };
  try {
    const ent = await db.entity.create({ data: { name: `ZZ Fees co ${tag}`, slug: `zz-fees-${tag}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = ent.id;
    const payFirst = await db.client.create({ data: { name: `ZZ Example Pay First ${tag}`, type: "promoter" } });
    const onAcct = await db.client.create({ data: { name: `ZZ Example On Account ${tag}`, type: "promoter", creditTerms: "account" } });
    made.clients.push(payFirst.id, onAcct.id);
    ok(payFirst.creditTerms === "advance", "a new client pays before the job until Finance change it");

    // Finance set credit terms; others can't
    let r = await send(a, "/api/finance/parties/credit", "PATCH", { id: payFirst.id, creditTerms: "account" });
    ok(r.ok && (await db.client.findUnique({ where: { id: payFirst.id } })).creditTerms === "account", "Finance can put a client on account");
    await send(a, "/api/finance/parties/credit", "PATCH", { id: payFirst.id, creditTerms: "advance" });
    const m = await login(client.email);
    r = await send(m, "/api/finance/parties/credit", "PATCH", { id: payFirst.id, creditTerms: "account" });
    ok(r.status === 403 && (await db.client.findUnique({ where: { id: payFirst.id } })).creditTerms === "advance", "someone without Finance can't (a client login here)");
    ok((await send(a, "/api/finance/parties/credit", "PATCH", { id: payFirst.id, creditTerms: "maybe" })).status === 400, "only the two choices");

    const S = `/api/spaces/${ent.slug}/rentals`;
    const line = date => ({ crewRole: "ZZ Rigger", crewPeople: 2, crewDays: 1, crewDate: date, crewStart: "08:00", crewEnd: "18:00", crewDayUnits: 1, unitPrice: 250 });
    const job = async (client, extra = {}) => json(await send(a, `${S}/hires`, "POST", { title: `ZZ Fees job ${tag}`, kind: "crew", clientId: client?.id ?? null, clientName: client?.name ?? `ZZ Example Walk-in ${tag}`, outDate: "2099-09-01", returnDate: "2099-09-01", charges: [line("2099-09-01")], ...extra }));
    const flags = id => db.financeFlag.findMany({ where: { hireId: id }, orderBy: { id: "asc" } });

    // Pay-first client: confirming flags the fees
    const j1 = await job(payFirst);
    r = await send(a, `/api/rentals/hires/${j1.id}`, "PATCH", { status: "confirmed" });
    const c1 = await json(r);
    let f = await flags(j1.id);
    ok(r.ok && c1.fees === "flagged" && f.length === 1 && f[0].kind === "fees" && f[0].key === `fees:${j1.id}` && f[0].netAmount === 500, "confirming a pay-first client's job sends its fees to Finance (£500)");
    ok(f[0].dueDate && f[0].dueDate.toISOString().slice(0, 10) === "2099-08-31", "…due the day before the job");
    r = await send(a, `/api/rentals/hires/${j1.id}/flags`, "POST", { kind: "invoice" });
    ok(r.status === 400 && !(await flags(j1.id)).some(x => x.kind === "invoice"), "with the fees flagged and nothing added, there's no second invoice yet");
    let inv;

    // The list and the booking warn until paid
    let list = await json(await a(S));
    let row = list.hires?.find(h => h.id === j1.id);
    ok(row?.fees && row.fees.net === 500 && !row.fees.paid, "the hires list knows the fees aren't paid");
    const plan = await db.crewPlan.findFirst({ where: { hireId: j1.id } });
    let g = await json(await a(`/api/crew/plans/${plan.id}`));
    ok(g.feesUnpaid === "with_finance", "the crew booking warns: fees with Finance");

    // Finance: paid before invoiced is refused; invoiced, then paid
    r = await send(a, `/api/finance/rentals-flags/${f[0].id}`, "PATCH", { paid: true });
    ok(r.status === 400, "fees can't be marked paid before they're invoiced");
    await send(a, `/api/finance/rentals-flags/${f[0].id}`, "PATCH", { status: "done", reference: "ZZ-INV-1" });
    g = await json(await a(`/api/crew/plans/${plan.id}`));
    ok(g.feesUnpaid === "invoiced", "…invoiced: the booking says it's waiting for the client to pay");
    r = await send(a, `/api/finance/rentals-flags/${f[0].id}`, "PATCH", { paid: true });
    ok(r.ok && (await db.financeFlag.findUnique({ where: { id: f[0].id } })).paidAt, "Finance mark the fees paid");
    g = await json(await a(`/api/crew/plans/${plan.id}`));
    list = await json(await a(S));
    ok(g.feesUnpaid === null && list.hires.find(h => h.id === j1.id).fees.paid === true, "…and the warnings go");

    // After the job: only what's been added since
    r = await send(a, `/api/rentals/hires/${j1.id}/flags`, "POST", { kind: "invoice" });
    ok(r.status === 400, "with nothing added, there's nothing more to invoice");
    const h1 = await db.rentalHire.findUnique({ where: { id: j1.id } });
    await db.rentalHireCharge.create({ data: { hireId: h1.id, description: "ZZ Crew expenses", quantity: 1, unitPrice: 80 } });
    r = await send(a, `/api/rentals/hires/${j1.id}/flags`, "POST", { kind: "invoice" });
    inv = (await flags(j1.id)).find(x => x.kind === "invoice");
    ok(r.ok && inv?.netAmount === 80 && /expenses and anything added/.test(inv.description), "the second invoice is only the expenses added since (£80)");

    // On-account client: nothing flagged on confirm; one invoice after
    const j2 = await job(onAcct);
    r = await send(a, `/api/rentals/hires/${j2.id}`, "PATCH", { status: "confirmed" });
    ok(r.ok && (await json(r)).fees === "no" && (await flags(j2.id)).length === 0, "an on-account client's job sends nothing on confirm");
    r = await send(a, `/api/rentals/hires/${j2.id}/flags`, "POST", { kind: "invoice" });
    ok(r.ok && (await flags(j2.id))[0]?.netAmount === 500, "…and is invoiced in full after");

    // Any crew job: fees now, crew expenses later (14 Dec 2026)
    const j7 = await job(onAcct);
    await send(a, `/api/rentals/hires/${j7.id}`, "PATCH", { status: "confirmed" });
    const cost = await db.rentalHireCost.create({ data: { hireId: j7.id, kind: "travel", description: "ZZ Train", quantity: 1, unitCost: 40 } });
    const zzCrew = await db.crew.create({ data: { name: `ZZ Fees Crew ${tag}`, email: `zz-fees-${tag}@example.test`, discipline: "LX" } });
    made.crew = zzCrew.id;
    await db.crewExpense.create({ data: { crewId: zzCrew.id, kind: "train", description: `ZZ Train ${tag}`, amount: 40, status: "approved", hireCostId: cost.id } });
    await db.rentalHireCharge.create({ data: { hireId: j7.id, description: "ZZ Train", quantity: 1, unitPrice: 41, costId: cost.id } });
    r = await send(a, `/api/rentals/hires/${j7.id}/flags`, "POST", { kind: "fees" });
    let fees = (await flags(j7.id)).find(x => x.kind === "fees");
    ok(r.ok && fees?.netAmount === 500 && fees.vatAmount === 100 && /expenses to follow/.test(fees.description), "an on-account job can invoice its fees on their own, leaving out the crew expenses already in (£500, not £541)");
    await db.rentalHireCharge.create({ data: { hireId: j7.id, description: "ZZ Crew expenses later", quantity: 1, unitPrice: 30 } });
    r = await send(a, `/api/rentals/hires/${j7.id}/flags`, "POST", { kind: "invoice" });
    inv = (await flags(j7.id)).find(x => x.kind === "invoice");
    ok(r.ok && inv?.netAmount === 71, "the second invoice has the expenses and what's added since (£71)");
    r = await send(a, `/api/rentals/hires/${j2.id}/flags`, "POST", { kind: "fees" });
    ok(r.status === 409, "a job already flagged to invoice in full can't have its fees flagged too");

    // Set on the job: overrides the client, both ways
    const j3 = await job(onAcct, { feesFirst: true });
    r = await send(a, `/api/rentals/hires/${j3.id}`, "PATCH", { status: "confirmed" });
    ok((await json(r)).fees === "flagged", "a job set to Before the job is flagged even for an on-account client");
    const j4 = await job(payFirst, { feesFirst: false });
    r = await send(a, `/api/rentals/hires/${j4.id}`, "PATCH", { status: "confirmed" });
    ok((await json(r)).fees === "no", "a job set to After the job isn't, even for a pay-first client");
    const j5 = await job(null);
    r = await send(a, `/api/rentals/hires/${j5.id}`, "PATCH", { status: "confirmed" });
    ok((await json(r)).fees === "flagged", "a client who isn't one of ours yet pays first");

    // Done: the reminder asks for expenses on a fees-first job
    const j6 = await job(null, { outDate: "2020-01-01", returnDate: "2020-01-02", charges: [line("2020-01-01")] });
    r = await send(a, `/api/rentals/hires/${j6.id}`, "PATCH", { status: "confirmed" });
    const c6 = await json(r);
    ok(c6.fees === "flagged" && c6.status === "returned", "a job confirmed after it's over is flagged and Done");
    const n = await db.notification.findFirst({ where: { kind: "crew_job_done", title: { contains: `ZZ Fees job ${tag}` } } });
    ok(n && /expenses/.test(n.title), "when a fees-first job is done, the reminder asks for its expenses");
  } finally {
    if (made.entity) {
      await db.notification.deleteMany({ where: { kind: { in: ["crew_job_done", "finance_flag"] }, OR: [{ title: { contains: tag } }, { body: { contains: tag } }] } }).catch(() => {});
      await db.crewPlan.deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.deleteMany({ where: { id: made.entity } }).catch(() => {});
    }
    if (made.crew) { await db.crewExpense.deleteMany({ where: { crewId: made.crew } }).catch(() => {}); await db.crew.delete({ where: { id: made.crew } }).catch(() => {}); }
    if (made.clients.length) await db.client.deleteMany({ where: { id: { in: made.clients } } }).catch(() => {});
  }
});
