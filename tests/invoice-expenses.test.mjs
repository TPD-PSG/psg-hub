import { run } from "./lib.mjs";

// Expenses on a freelancer's emailed invoice (11 Dec 2026): the expense lines are read with the rest
// of the invoice; filing it against their PO (or booking) keeps the labour there and sends the
// expenses to Crew expenses, waiting to be checked. Nothing calls the AI: the lines are put on the
// invoice by hand, as the reader would. Made-up crew only; nothing is emailed.
export default () => run("invoice-expenses", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, , admin] = users;
  const made = { crewId: null, planId: null, poId: null, emailedIds: [], billIds: [], entityId: null, hireId: null, jobIds: [], settings: null };
  const json = r => r.json().catch(() => ({}));
  try {
    made.settings = await db.setting.findMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } });
    await db.setting.deleteMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } }); // 55p a mile

    // ── The rules, on their own ────────────────────────────────────────────
    const C = await import("../lib/invoiceExpensesCore.ts");
    const E = await import("../lib/crewExpensesCore.ts");
    const lines = C.cleanLines([
      { kind: "train", description: "Train Leeds to London", date: "2026-11-20", fromPlace: null, toPlace: null, miles: null, amount: 64.2 },
      { kind: "mileage", description: "Mileage to Birmingham", date: null, fromPlace: "Leeds", toPlace: "Birmingham", miles: 92, amount: 41.4 },
      { kind: "other", description: "Parking", date: "not a date", fromPlace: null, toPlace: null, miles: null, amount: "£12.00" },
      { kind: "other", description: "Nothing to pay", amount: null },
      { kind: "spaceship", description: "Taxi", amount: 18.5 },
      "rubbish",
    ]);
    ok(lines.length === 4 && lines[2].amount === 12 && lines[2].date === null && lines[3].kind === "other", "what's read is tidied: amounts as numbers, bad dates dropped, lines with nothing to pay left out, unknown kinds become other");
    const mil = C.linePay(lines[1], 0.55);
    ok(mil.pay === 41.4 && mil.charge === 50.6 && mil.differs === -9.2, "mileage is paid as invoiced (£41.40), charged to the client at the Hub's rate (92 × 55p = £50.60), and the difference is shown (11 Dec 2026)");
    ok(C.linePay(lines[0], 0.55).pay === 64.2 && C.linePay(lines[0], 0.55).differs === null, "a fare is paid as the invoice charges it");
    const claims = [{ id: 1, kind: "other", amount: 12, status: "approved", crewInvoiceId: null }, { id: 2, kind: "train", amount: 64.2, status: "rejected", crewInvoiceId: null }, { id: 3, kind: "train", amount: 64.2, status: "approved", crewInvoiceId: 999 }];
    ok(C.alreadyClaimed(lines[2], 0.55, claims, 5)?.id === 1, "a line matching a claim they've already sent (same cost, same money) is spotted");
    ok(C.alreadyClaimed(lines[0], 0.55, claims, 5) === null, "…but not a rejected claim, or one paid on another invoice");
    ok(C.parseLines(null) === null && C.parseLines("not json").length === 0 && C.parseLines(JSON.stringify([{ ...lines[0], addedId: 7 }]))[0].addedId === 7, "stored lines read back, with the claim each became");

    // ── A freelancer with a PO for a crew booking ──────────────────────────
    const ent = await db.entity.create({ data: { name: `ZZ Expense Co ${Math.random().toString(36).slice(2, 8)}`, slug: `zz-expco-${Math.random().toString(36).slice(2, 8)}` } });
    made.entityId = ent.id;
    const crew = await db.crew.create({ data: { name: "Invexp Testcrew", discipline: "Lighting", email: "invexp-crew@example.test" } });
    made.crewId = crew.id;
    const hire = await db.rentalHire.create({ data: { entityId: ent.id, number: `H-TEST-${Date.now().toString(36)}`, title: "Invoice expenses test hire", outDate: new Date(Date.now() - 6 * 86400e3), returnDate: new Date(Date.now() - 3 * 86400e3), clientName: "Test Client Ltd" } });
    made.hireId = hire.id;
    const plan = await db.crewPlan.create({ data: { name: "ZZ Invexp plan", status: "confirmed", hireId: hire.id } });
    made.planId = plan.id;
    const pick = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "r1", crewId: crew.id, status: "confirmed", token: `invexpTok_${Date.now().toString(36)}`.padEnd(24, "z") } });
    const po = await db.purchaseOrder.create({ data: { number: `PO-TEST-${Date.now().toString(36)}`, entityId: ent.id, status: "approved", supplierName: crew.name, crewPlanId: plan.id, crewId: crew.id, lines: { create: [{ description: "4 days LX", quantity: 4, unitCost: 200 }] } } });
    made.poId = po.id;
    // A parking claim they already sent themselves
    const own = await db.crewExpense.create({ data: { crewId: crew.id, pickId: pick.id, kind: "other", description: "Parking at the venue", amount: 12, status: "approved", source: "crew" } });

    const stored = C.cleanLines([
      { kind: "train", description: "Train Leeds to London", date: "2026-11-20", amount: 64.2 },
      { kind: "mileage", description: "Mileage to Birmingham", fromPlace: "Leeds", toPlace: "Birmingham", miles: 92, amount: 41.4 },
      { kind: "other", description: "Parking", amount: 12 },
    ]);
    const pdf = Buffer.from("%PDF-1.4\n% ZZ test invoice\n").toString("base64");
    const em = await db.emailedInvoice.create({ data: { mailbox: "project", messageId: `test-invexp-${Date.now()}`, attachmentName: "inv.pdf", receivedAt: new Date(), name: "inv.pdf", mime: "application/pdf", size: 30, file: pdf, supplier: crew.name, fromAddress: crew.email, invoiceNumber: "IE-1", net: 717.6, vat: 0, gross: 717.6, expenseLines: JSON.stringify(stored) } });
    made.emailedIds.push(em.id);

    const a = await login(admin.email), c = await login(client.email);
    let r = await a(`/api/emailed-invoices/${em.id}`);
    let d = await json(r);
    ok(r.status === 200 && d.expenses?.read === true && d.expenses.lines.length === 3 && d.expenses.lines[1].pay === 41.4 && d.expenses.lines[1].charge === 50.6 && d.expenses.lines[1].differs === -9.2, "the invoice panel lists the expense lines read from it: mileage paid as invoiced, charged at 55p");
    { const mine = [...(d.suggestedPos ?? []), ...(d.pos ?? [])].find(x => x.id === po.id);
      ok(mine?.forLabel === "ZZ Invexp plan", "the PO choices say what each PO is for: its crew booking's name (11 Dec 2026)"); }
    r = await c(`/api/emailed-invoices/${em.id}`);
    ok(r.status === 403 || r.status === 401, "clients can't see it");
    const before = (d.pos ?? []).find(p => p.id === po.id);
    ok(before && before.total === 800 && before.invoiced === 0, "their PO is £800, nothing invoiced yet");

    r = await a(`/api/emailed-invoices/${em.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ent.id, as: "po", purchaseOrderId: po.id }) });
    d = await json(r);
    ok(r.status === 201 && d.expenses?.added === 2 && d.expenses.linked === 1 && d.expenses.total === 117.6, "filing it on the PO sends the expenses on: two new claims, and the parking they'd already sent is linked, not added twice");
    made.billIds.push((await db.emailedInvoice.findUnique({ where: { id: em.id }, select: { companyInvoiceId: true } }))?.companyInvoiceId);
    const mine = await db.crewExpense.findMany({ where: { crewId: crew.id }, orderBy: { id: "asc" } });
    const train = mine.find(x => x.kind === "train"), miles = mine.find(x => x.kind === "mileage");
    ok(mine.length === 3 && train?.status === "submitted" && train.source === "invoice" && train.amount === 64.2 && train.crewInvoiceId === em.id && train.pickId === pick.id && train.hireId === hire.id, "each new claim waits to be checked in Crew expenses, marked as from their invoice and paid on it, on their booking");
    ok(miles?.amount === 41.4 && miles.miles === 92 && miles.mileRate === 0.55 && miles.fromPlace === "Leeds" && E.chargeOf(miles) === 50.6, "mileage is claimed as invoiced (£41.40), keeping the miles and 55p rate so the client is charged £50.60");
    ok(!!train?.receiptName && (!!train.receiptKey || !!train.receiptData), "the invoice is kept as the receipt");
    ok((await db.crewExpense.findUnique({ where: { id: own.id } })).crewInvoiceId === em.id, "their own parking claim is now marked as paid on this invoice");
    const after = await db.emailedInvoice.findUnique({ where: { id: em.id }, select: { filedNote: true, expenseLines: true } });
    ok(/expenses £117\.60 to Crew expenses/.test(after.filedNote ?? "") && C.parseLines(after.expenseLines).every(l => l.addedId), "the filed note says so, and each line knows the claim it became");
    d = await json(await a(`/api/emailed-invoices/${em.id}`));
    ok((d.pos ?? []).find(p => p.id === po.id)?.invoiced === 600, "the PO counts the labour only: £717.60 less £117.60 of expenses = £600");
    { const al = (d.pos ?? []).find(p => p.id === po.id)?.allocations ?? [];
      ok(al.length === 1 && al[0].net === 717.6 && al[0].expenses === 117.6 && al[0].onPo === 600, "…and lists the invoice on it: its net, the expenses that went to Crew expenses, and what's on the PO (11 Dec 2026)"); }
    { const fl = await json(await a("/api/finance/purchase-orders?side=psg"));
      const p = fl.pos?.find(x => x.id === po.id);
      ok(p?.bills?.length === 1 && p.bills[0].net === 717.6 && p.bills[0].expenses === 117.6 && p.bills[0].fee === 600 && p.invoiced === 600 && p.left === 200, "Finance's PO view splits the invoice: £600 fee against the PO, £117.60 expenses in Crew expenses (11 Dec 2026)"); }
    d = await json(await a("/api/crew-expenses?show=waiting&q=Invexp"));
    const waitingItems = (d.groups ?? []).flatMap(g => g.items);
    ok(waitingItems.length === 2 && waitingItems.every(i => i.source === "invoice" && i.crewInvoice === "Paid on their invoice IE-1"), "they show on the Crew expenses page, waiting, from their invoice");
    r = await a(`/api/emailed-invoices/${em.id}/expenses`, { method: "POST" });
    ok(r.status === 400, "a filed invoice isn't read again");

    // ── An invoice with no expense lines changes nothing ───────────────────
    const em2 = await db.emailedInvoice.create({ data: { mailbox: "project", messageId: `test-invexp2-${Date.now()}`, attachmentName: "inv2.pdf", receivedAt: new Date(), name: "inv2.pdf", mime: "application/pdf", size: 30, file: pdf, supplier: crew.name, invoiceNumber: "IE-2", net: 100, vat: 0, gross: 100, expenseLines: "[]" } });
    made.emailedIds.push(em2.id);
    d = await json(await a(`/api/emailed-invoices/${em2.id}`));
    ok(d.expenses?.read === true && d.expenses.lines.length === 0, "an invoice that's all labour says so");
    r = await a(`/api/emailed-invoices/${em2.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ent.id, as: "po", purchaseOrderId: po.id }) });
    d = await json(r);
    made.billIds.push((await db.emailedInvoice.findUnique({ where: { id: em2.id }, select: { companyInvoiceId: true } }))?.companyInvoiceId);
    ok(r.status === 201 && (d.expenses?.added ?? 0) === 0 && (await db.crewExpense.count({ where: { crewId: crew.id } })) === 3, "…and filing it adds no claims");

    // ── A booking without a PO (a rentals crew job) ────────────────────────
    const job = await db.crewJob.create({ data: { hireId: hire.id, role: "Invexp LX", date: new Date(Date.now() - 5 * 86400e3), places: 1, payRate: 200, payUnit: "day" } });
    made.jobIds.push(job.id);
    const offer = await db.crewOffer.create({ data: { jobId: job.id, crewId: crew.id, token: `invexpOffer_${Date.now().toString(36)}`.padEnd(24, "z"), status: "booked" } });
    const em3 = await db.emailedInvoice.create({ data: { mailbox: "project", messageId: `test-invexp3-${Date.now()}`, attachmentName: "inv3.pdf", receivedAt: new Date(), name: "inv3.pdf", mime: "application/pdf", size: 30, file: pdf, supplier: crew.name, invoiceNumber: "IE-3", net: 233, vat: 0, gross: 233, expenseLines: JSON.stringify(C.cleanLines([{ kind: "train", description: "Train to Manchester", amount: 33 }])) } });
    made.emailedIds.push(em3.id);
    d = await json(await a(`/api/emailed-invoices/${em3.id}`));
    ok((d.bookings ?? []).some(b => b.key === `offer:${offer.id}`), "their rentals booking is offered");
    r = await a(`/api/emailed-invoices/${em3.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ent.id, as: "freelancer", crewId: crew.id, booking: `offer:${offer.id}` }) });
    d = await json(r);
    made.billIds.push((await db.emailedInvoice.findUnique({ where: { id: em3.id }, select: { companyInvoiceId: true } }))?.companyInvoiceId);
    const fare = await db.crewExpense.findFirst({ where: { crewId: crew.id, description: "Train to Manchester" } });
    ok(r.status === 201 && d.expenses?.added === 1 && fare?.offerId === offer.id && fare.hireId === hire.id && fare.status === "submitted" && fare.crewInvoiceId === em3.id, "filed against a booking, the expense goes to Crew expenses on that booking too");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: "Invexp Testcrew" } } }).catch(() => null);
    await db.notification.deleteMany({ where: { body: { contains: "Invexp Testcrew" } } }).catch(() => null);
    if (made.crewId) await db.crewExpense.deleteMany({ where: { crewId: made.crewId } });
    if (made.emailedIds.length) await db.emailedInvoice.deleteMany({ where: { id: { in: made.emailedIds } } });
    const bills = made.billIds.filter(Boolean);
    if (bills.length) { await db.jobCost.deleteMany({ where: { description: { contains: "IE-" }, supplier: "Invexp Testcrew" } }).catch(() => null); await db.companyInvoice.deleteMany({ where: { id: { in: bills } } }); }
    if (made.poId) await db.purchaseOrder.delete({ where: { id: made.poId } }).catch(() => null);
    if (made.jobIds.length) await db.crewJob.deleteMany({ where: { id: { in: made.jobIds } } });
    if (made.planId) await db.crewPlan.delete({ where: { id: made.planId } }).catch(() => null);
    if (made.hireId) await db.rentalHire.delete({ where: { id: made.hireId } }).catch(() => null);
    if (made.crewId) { await db.supplier.deleteMany({ where: { name: "Invexp Testcrew" } }).catch(() => null); await db.crew.delete({ where: { id: made.crewId } }).catch(() => null); }
    if (made.entityId) await db.entity.delete({ where: { id: made.entityId } }).catch(() => null);
    await db.setting.deleteMany({ where: { key: { in: ["crewExpenseMileRate", "crewExpenseRechargePct"] } } });
    for (const s of made.settings ?? []) await db.setting.create({ data: { key: s.key, value: s.value } });
    ok(!(await db.crew.findFirst({ where: { name: "Invexp Testcrew" } })) && !(await db.emailedInvoice.findFirst({ where: { messageId: { startsWith: "test-invexp" } } })), "test records cleaned up");
  }
});
