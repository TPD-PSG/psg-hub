import { run } from "./lib.mjs";

// Crew expenses, stage 3 (6 Dec 2026): the sheet for a job number, putting approved claims on the
// client's bill (travel and stay on a hire, else a draft sales invoice) with the 2.5% recharge, and
// checking them against the crew member's own invoice. Made-up crew only; nothing is emailed.
export default () => run("crew-expenses-bill", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, , admin] = users;
  const made = { crewIds: [], jobIds: [], hireId: null, entityId: null, invoiceIds: [], emailedId: null, settings: null };
  let ENT = null;
  try {
    ENT = (await db.entity.create({ data: { name: `ZZ Filing Co ${Math.random().toString(36).slice(2, 8)}`, slug: `zz-filing-${Math.random().toString(36).slice(2, 8)}` }, select: { id: true } })).id; // filing needs a company (10 Dec 2026)
    made.settings = await db.setting.findMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } });
    await db.setting.deleteMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } }); // the defaults: 55p, 2.5%

    // ── The sheet, on its own ──────────────────────────────────────────────
    const S = await import("../lib/crewExpenseSheet.ts");
    const claims = [
      { crew: "Lez Moore", shift: "Load In", kind: "mileage", amount: 204.6, fromPlace: "Home", toPlace: "B1", miles: 186, returnTrip: true, mileRate: 0.55, status: "approved" },
      { crew: "Lez Moore", shift: "load in", kind: "other", amount: 10, description: "Parking", status: "approved" },
      { crew: "Lez Moore", shift: "Load Out", kind: "train", amount: 40, status: "approved" },
      { crew: "Sam Testing", shift: null, job: { role: "LX", date: "2026-12-01" }, kind: "train", amount: 60.5, status: "approved" },
      { crew: "Sam Testing", shift: null, kind: "train", amount: 99, status: "submitted" },
    ];
    const sh = S.expenseSheet(claims, 2.5);
    ok(sh.rows.length === 3 && sh.rows[0].mileage === 204.6 && sh.rows[0].other === 10 && sh.rows[0].total === 214.6 && sh.rows[0].recharge === 219.97, "a row per person per shift (the same shift whatever its case): train, mileage, expenses, total and +2.5%");
    ok(sh.rows[0].mileageNote === "Home to B1 (186 Miles/way)\nReturn" && sh.rows[0].mileageSum === "(186*2)*0.55" && sh.rows[0].otherNote === "Parking", "mileage written as Crewing write it, with its sum, and what each cost was");
    ok(sh.rows[2].shift === "LX" && !sh.rows.some(r => r.total === 99), "no shift given: the booking's role; only approved claims");
    ok(sh.totals.total === 315.1 && sh.totals.train === 100.5 && sh.totals.recharge === 322.98, "totals, and the recharge on the total");

    // ── A hire and a show, each with an approved claim ─────────────────────
    const a = await login(admin.email), c = await login(client.email);
    const json = r => r.json().catch(() => ({}));
    const ent = await db.entity.create({ data: { name: "Bill Test Rentals", shortName: "BTR" } });
    made.entityId = ent.id;
    const hire = await db.rentalHire.create({ data: { entityId: ent.id, number: `H-TEST-${Date.now().toString(36)}`, title: "Bill test hire", outDate: new Date(Date.now() - 5 * 86400e3), returnDate: new Date(Date.now() - 2 * 86400e3), clientName: "Test Client Ltd", flexNumber: "26-9921" } });
    made.hireId = hire.id;
    const prod = await db.production.findFirst({ select: { id: true, name: true } });
    const crew = await db.crew.create({ data: { name: "Billme Testcrew", discipline: "Lighting" } });
    made.crewIds.push(crew.id);
    const day = new Date(Date.now() - 4 * 86400e3);
    const hjob = await db.crewJob.create({ data: { hireId: hire.id, role: "Bill test LX", date: day, places: 1, payRate: 200, payUnit: "day" } });
    const pjob = await db.crewJob.create({ data: { productionId: prod.id, role: "Bill test sound", date: day, places: 1, flexNumber: "26-9922" } });
    made.jobIds.push(hjob.id, pjob.id);
    const tok = s => `${s}Bill_${Date.now().toString(36)}`.padEnd(24, "z");
    const hoff = await db.crewOffer.create({ data: { jobId: hjob.id, crewId: crew.id, token: tok("h"), status: "booked" } });
    const poff = await db.crewOffer.create({ data: { jobId: pjob.id, crewId: crew.id, token: tok("p"), status: "booked" } });
    const base = { crewId: crew.id, status: "approved" };
    const h1 = await db.crewExpense.create({ data: { ...base, offerId: hoff.id, kind: "train", description: "Home to Leeds return", amount: 50, shift: "Load In" } });
    const h2 = await db.crewExpense.create({ data: { ...base, offerId: hoff.id, kind: "mileage", description: "Home to depot and back", fromPlace: "Home", toPlace: "Depot", miles: 10, returnTrip: true, mileRate: 0.55, amount: 11 } });
    const h3 = await db.crewExpense.create({ data: { crewId: crew.id, offerId: hoff.id, kind: "other", description: "Parking", amount: 7, status: "submitted" } });
    const p1 = await db.crewExpense.create({ data: { ...base, offerId: poff.id, productionId: prod.id, kind: "train", description: "To the venue", amount: 100 } });

    // ── On the client's bill ───────────────────────────────────────────────
    const bill = (who, project) => who("/api/crew-expenses/recharge", { method: "POST", body: JSON.stringify({ project }) });
    ok((await bill(c, "26-9921")).status === 403, "clients can't do it");
    let d = await json(await a("/api/crew-expenses?show=all&q=Billme"));
    const gh = d.groups.find(g => g.project === "26-9921");
    ok(gh?.toBill === 2, "the job shows how many approved claims aren't on the bill yet");
    let r = await bill(a, "26-9921");
    d = await json(r);
    ok(r.status === 200 && d.onHire === 2 && d.hires[0] === hire.number && !d.invoice, "on a hire: approved claims go on the hire");
    const costs = await db.rentalHireCost.findMany({ where: { hireId: hire.id }, include: { charge: true }, orderBy: { id: "asc" } });
    ok(costs.length === 2 && costs[0].kind === "travel" && costs[0].unitCost === 50 && costs[0].charge?.unitPrice === 51.25 && costs[0].crewId === crew.id, "…as travel and stay: our cost, and the client charged 2.5% more");
    ok(costs[1].kind === "mileage" && costs[1].quantity === 20 && costs[1].unitCost === 0.55 && Math.abs(costs[1].charge.quantity * costs[1].charge.unitPrice - 11.275) < 0.001, "…mileage by the mile");
    ok((await db.crewExpense.findUnique({ where: { id: h3.id } })).hireCostId === null, "claims still to check stay off the bill");
    ok((await bill(a, "26-9921")).status === 409, "the same claims can't go on twice");

    r = await bill(a, "26-9922");
    d = await json(r);
    made.invoiceIds.push(d.invoice?.id);
    const inv = d.invoice ? await db.companyInvoice.findUnique({ where: { id: d.invoice.id } }) : null;
    ok(r.status === 200 && inv?.type === "sales" && inv.status === "draft" && inv.netAmount === 102.5 && inv.vatAmount === 20.5 && inv.reference === "26-9922" && inv.production === prod.name, "not a hire: a draft sales invoice for Finance, the total + 2.5% and VAT");

    d = await json(await a("/api/crew-expenses?show=all&q=Billme"));
    const items = d.groups.flatMap(g => g.items);
    ok(items.find(i => i.id === h1.id)?.onBill?.label === `On hire ${hire.number}` && items.find(i => i.id === p1.id)?.onBill?.kind === "invoice", "each claim says where it was billed");
    ok((await a(`/api/crew-expenses/${h1.id}`, { method: "PATCH", body: JSON.stringify({ status: "rejected", note: "x" }) })).status === 409, "once it's on the bill it can't be changed");

    // ── Against their own invoice ──────────────────────────────────────────
    const bks = await json(await a(`/api/emailed-invoices/crew-bookings?crewId=${crew.id}`));
    const list = Array.isArray(bks) ? bks : bks.bookings ?? [];
    const hb = list.find(b => b.key === `offer:${hoff.id}`);
    ok(hb?.expected === 200 && hb.expenses?.approved === 61 && hb.expenses.waiting === 7, "their booking shows its pay and the expenses on it (approved, and still to check)");
    const em = await db.emailedInvoice.create({ data: { mailbox: "project", messageId: `test-bill-${Date.now()}`, attachmentName: "inv.pdf", receivedAt: new Date(), name: "inv.pdf", mime: "application/pdf", size: 10, file: "", supplier: "Billme Testcrew", invoiceNumber: "BT-1", net: 261, vat: 0, gross: 261 } });
    made.emailedId = em.id;
    r = await a(`/api/emailed-invoices/${em.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ENT, as: "freelancer", crewId: crew.id, booking: `offer:${hoff.id}` }) });
    ok(r.status === 201, "their invoice is filed against the booking");
    const after = await db.crewExpense.findMany({ where: { offerId: hoff.id }, orderBy: { id: "asc" } });
    ok(after.filter(x => x.crewInvoiceId === em.id).length === 2 && after.find(x => x.id === h3.id).crewInvoiceId === null, "…and their approved claims are marked as paid on it");
    d = await json(await a("/api/crew-expenses?show=all&q=Billme"));
    ok(d.groups.flatMap(g => g.items).find(i => i.id === h2.id)?.crewInvoice === "Paid on their invoice BT-1", "the claim says which invoice paid it");
  } finally {
    // Filing their invoice also put it on Purchase invoices, waiting for approval, and told Finance
    if (made.emailedId) {
      const filed = await db.emailedInvoice.findUnique({ where: { id: made.emailedId }, select: { companyInvoiceId: true } }).catch(() => null);
      if (filed?.companyInvoiceId) made.invoiceIds.push(filed.companyInvoiceId);
      await db.notification.deleteMany({ where: { title: { contains: "Billme Testcrew" }, link: { startsWith: "/approve-invoices" } } });
    }
    if (made.emailedId) await db.emailedInvoice.delete({ where: { id: made.emailedId } }).catch(() => null);
    if (made.crewIds.length) await db.crewExpense.deleteMany({ where: { crewId: { in: made.crewIds } } });
    const ids = made.invoiceIds.filter(Boolean);
    if (ids.length) await db.companyInvoice.deleteMany({ where: { id: { in: ids } } });
    if (made.jobIds.length) await db.crewJob.deleteMany({ where: { id: { in: made.jobIds } } });
    if (made.hireId) await db.rentalHire.delete({ where: { id: made.hireId } }).catch(() => null);
    if (made.entityId) await db.entity.delete({ where: { id: made.entityId } }).catch(() => null);
    if (made.crewIds.length) await db.crew.deleteMany({ where: { id: { in: made.crewIds } } });
    await db.setting.deleteMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } });
    for (const s of made.settings ?? []) await db.setting.create({ data: { key: s.key, value: s.value } });
    ok((await db.crewExpense.count({ where: { crewId: { in: made.crewIds } } })) === 0 && !(await db.rentalHire.findFirst({ where: { title: "Bill test hire" } })), "test records cleaned up");
    if (ENT) await db.entity.delete({ where: { id: ENT } }).catch(() => {});
  }
});
