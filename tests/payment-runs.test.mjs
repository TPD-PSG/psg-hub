import { run } from "./lib.mjs";

// Payment runs (6 Dec 2026): approved supplier invoices paid together, grouped by supplier, marked
// paid in one go, then a remittance email to each. No email is sent here: sending is only checked
// for the errors it gives before anything goes (no mail is set up in tests).
export default () => run("payment-runs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { ci: [], runs: [], sup: [], entity: null, ents: [] };
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const R = await import("../lib/paymentRunCore.ts");
    const L = (o) => ({ invoiceId: 1, supplierId: null, party: "X", reference: null, issueDate: null, dueDate: null, amount: 0, email: null, ...o });
    const g = R.bySupplier([
      L({ invoiceId: 1, supplierId: 5, party: "Timber Co", amount: 100, issueDate: "2026-11-10" }),
      L({ invoiceId: 2, supplierId: 5, party: "Timber Co Ltd", amount: 50.5, issueDate: "2026-11-01", email: "acc@timber.example.test" }),
      L({ invoiceId: 3, party: "Paint  place", amount: 400 }),
      L({ invoiceId: 4, party: "paint place", amount: 1 }),
    ]);
    ok(g.length === 2 && g[0].party === "Paint  place" && g[0].total === 401, "grouped by supplier, biggest first; typed names match whatever the case and spacing");
    ok(g[1].total === 150.5 && g[1].lines.map(l => l.invoiceId).join() === "2,1" && g[1].email === "acc@timber.example.test", "each supplier's invoices oldest first, with an email if any has one");
    ok(R.dueBy("2026-12-04", "2026-12-04") && !R.dueBy("2026-12-05", "2026-12-04") && R.dueBy(null, "2026-12-04"), "ticked when due by the pay day, or with no due date");
    ok(R.amountFor(null, 120) === 120 && R.amountFor(50, 120) === 50 && R.amountFor(500, 120) === 120 && R.amountFor(-5, 120) === 0, "never pays more than is left");
    const e = R.remittanceEmail(g[1], "2026-12-04", "Production Solutions Group Limited");
    ok(e.subject.includes("£150.50") && e.body.includes("Timber Co") && e.body.includes("Invoice (no number)") && e.body.includes("4 December 2026"), "the remittance says what was paid, when, for which invoices");

    // ── Set up: two suppliers' approved invoices, one waiting ───────────────
    made.entity = await db.entity.create({ data: { name: "PR test company", slug: "pr-test-co" } });
    const s1 = await db.supplier.create({ data: { name: "PR Test Timber", email: "accounts@pr-timber.example.test" } });
    const s2 = await db.supplier.create({ data: { name: "PR Test Paint" } });
    made.sup.push(s1.id, s2.id);
    const inv = (over) => db.companyInvoice.create({ data: { type: "purchase", kind: "invoice", description: "PR test", status: "received", approval: "approved", entityId: made.entity.id, issueDate: new Date("2026-11-20"), ...over } });
    const i1 = await inv({ party: "PR Test Timber", supplierId: s1.id, reference: "PRT-1", netAmount: 100, vatAmount: 20, dueDate: new Date("2026-12-01") });
    const i2 = await inv({ party: "PR Test Timber", supplierId: s1.id, reference: "PRT-2", netAmount: 50, vatAmount: 10, dueDate: new Date("2027-03-01") });
    const i3 = await inv({ party: "PR Test Paint", supplierId: s2.id, reference: "PRP-1", netAmount: 200, vatAmount: 40, paidAmount: 40, dueDate: new Date("2026-11-30") });
    await db.invoicePayment.create({ data: { invoiceId: i3.id, amount: 40, paidOn: new Date("2026-11-25"), method: "bank" } });
    const i4 = await inv({ party: "PR Test Paint", supplierId: s2.id, reference: "PRP-2", netAmount: 10, vatAmount: 2, approval: "waiting" });
    made.ci.push(i1.id, i2.id, i3.id, i4.id);

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await f("/api/finance/payment-runs")).status === 403, "a freelancer can't see payment runs");
    ok((await m("/api/finance/payment-runs")).status === 403, "nor can staff without Finance");
    ok((await send(m, "/api/finance/payment-runs", "POST", { payOn: "2026-12-04", items: [{ invoiceId: i1.id }] })).status === 403, "or make one");

    // ── What can go on a run ─────────────────────────────────────────────────
    let d = await json(await a(`/api/finance/payment-runs/candidates?payOn=2026-12-04&entityId=${made.entity.id}`));
    const ids = (d.lines ?? []).map(l => l.invoiceId);
    ok(ids.includes(i1.id) && ids.includes(i2.id) && ids.includes(i3.id) && !ids.includes(i4.id), "approved, unpaid invoices are offered; waiting ones aren't");
    ok(d.waiting?.count === 1 && d.waiting.total === 12, "it says how much is still waiting for approval");
    ok(d.lines.find(l => l.invoiceId === i1.id)?.due === true && d.lines.find(l => l.invoiceId === i2.id)?.due === false, "those due by the pay day are ticked");
    ok(d.lines.find(l => l.invoiceId === i3.id)?.amount === 200, "a part-paid invoice offers what's left");
    ok(d.lines.find(l => l.invoiceId === i1.id)?.email === "accounts@pr-timber.example.test", "with the supplier's email for the remittance");

    // ── Make a draft ─────────────────────────────────────────────────────────
    ok((await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-04", items: [] })).status === 400, "a run needs invoices");
    ok((await send(a, "/api/finance/payment-runs", "POST", { items: [{ invoiceId: i1.id }] })).status === 400, "and a pay day");
    let r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-04", entityId: made.entity.id, items: [{ invoiceId: i4.id }] });
    ok(r.status === 400 && (await json(r)).error?.includes("approved"), "an invoice waiting for approval can't go on");
    r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-04", entityId: made.entity.id, items: [{ invoiceId: i1.id }, { invoiceId: i3.id, amount: 999 }] });
    d = await json(r);
    if (d.id) made.runs.push(d.id);
    ok(r.status === 201 && d.number > 0, "Finance makes a draft run");
    const run1 = d.id;
    d = await json(await a(`/api/finance/payment-runs/${run1}`));
    ok(d.status === "draft" && d.total === 320 && d.groups?.length === 2, "it's grouped by supplier, and never asks for more than is left (£120 + £200)");
    ok(d.groups[0].party === "PR Test Paint" && d.groups[0].remittance.subject.includes("£200.00"), "each supplier has a remittance ready");
    r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-04", entityId: made.entity.id, items: [{ invoiceId: i1.id }] });
    ok(r.status === 400 && (await json(r)).error?.includes("already on payment run"), "an invoice can't be on two draft runs");
    d = await json(await a(`/api/finance/payment-runs/candidates?payOn=2026-12-04&entityId=${made.entity.id}`));
    ok(!d.lines.some(l => l.invoiceId === i1.id) && d.lines.some(l => l.invoiceId === i2.id), "and it leaves the list to pick from");
    ok((await send(a, `/api/finance/payment-runs/${run1}/remittances`, "POST", { emails: [{ key: "x" }] })).status === 409, "no remittances until it's paid");

    // ── Change the draft ─────────────────────────────────────────────────────
    r = await send(a, `/api/finance/payment-runs/${run1}`, "PATCH", { items: [{ invoiceId: i1.id, amount: 60 }, { invoiceId: i3.id }, { invoiceId: i2.id }] });
    d = await json(r);
    ok(r.status === 200 && d.total === 320 && d.count === 3, "Finance can pay part of one and add another");
    r = await send(a, `/api/finance/payment-runs/${run1}`, "PATCH", { payOn: "2026-12-05" });
    d = await json(r);
    ok(r.status === 200 && String(d.payOn).startsWith("2026-12-05") && d.count === 3, "the pay day of a draft can be changed, keeping its invoices");
    ok((await send(a, `/api/finance/payment-runs/${run1}`, "PATCH", { payOn: "not a day" })).status === 400, "a pay day has to be a real day");
    await send(a, `/api/finance/payment-runs/${run1}`, "PATCH", { payOn: "2026-12-04" }); // back to the day the checks below expect

    // ── Pay it ───────────────────────────────────────────────────────────────
    r = await send(a, `/api/finance/payment-runs/${run1}/paid`, "POST", {});
    d = await json(r);
    ok(r.status === 200 && d.run?.status === "paid" && d.skipped?.length === 0, "marking it paid pays every invoice on it");
    const after = await db.companyInvoice.findMany({ where: { id: { in: [i1.id, i2.id, i3.id] } }, include: { payments: true } });
    const by = id => after.find(x => x.id === id);
    ok(by(i1.id).paidAmount === 60 && by(i1.id).status === "received", "a part payment leaves it unpaid with the rest to pay");
    ok(by(i2.id).status === "paid" && by(i3.id).status === "paid" && by(i3.id).paidAmount === 240, "the others are paid in full");
    ok(by(i2.id).payments[0]?.method === "bank" && by(i2.id).payments[0].note === `Payment run ${d.run.number}` && by(i2.id).payments[0].paidOn.toISOString().slice(0, 10) === "2026-12-04", "each payment is a bank payment on the pay day, noting the run");
    ok((await send(a, `/api/finance/payment-runs/${run1}/paid`, "POST", {})).status === 409, "it can't be paid twice");
    ok((await send(a, `/api/finance/payment-runs/${run1}`, "PATCH", { note: "x" })).status === 409 && (await a(`/api/finance/payment-runs/${run1}`, { method: "DELETE" })).status === 409, "once paid it can't be changed or deleted");

    // ── Remittances: checked before anything goes ───────────────────────────
    d = await json(await a(`/api/finance/payment-runs/${run1}`));
    const timber = d.groups.find(x => x.party === "PR Test Timber"), paint = d.groups.find(x => x.party === "PR Test Paint");
    ok(timber?.email === "accounts@pr-timber.example.test" && !paint?.email, "the supplier's email is filled in where we have it");
    ok((await send(a, `/api/finance/payment-runs/${run1}/remittances`, "POST", { emails: [] })).status === 400, "pick at least one to send");
    r = await send(a, `/api/finance/payment-runs/${run1}/remittances`, "POST", { emails: [{ key: paint.key, to: "", subject: "s", body: "b" }] });
    ok(r.status === 400 && (await json(r)).error?.includes("PR Test Paint"), "a supplier with no email needs one put in");
    ok((await send(a, `/api/finance/payment-runs/${run1}/remittances`, "POST", { emails: [{ key: "s:999999", to: "x@example.test", subject: "s", body: "b" }] })).status === 400, "only suppliers on the run");
    ok((await send(a, `/api/finance/payment-runs/${run1}/remittances`, "POST", { emails: [{ key: timber.key, to: timber.email, subject: "", body: "b" }] })).status === 400, "an email needs a subject");

    // ── One bank account per run: TWS (own account) never shares a run ───────
    const shared = await db.entity.create({ data: { name: "PR test rentals", slug: "pr-test-rentals", bankWithId: made.entity.id } });
    const tws = await db.entity.create({ data: { name: "PR test TWS", slug: "pr-test-tws" } });
    made.ents.push(shared.id, tws.id);
    const iS = await inv({ party: "PR Test Paint", supplierId: s2.id, reference: "PRS-1", netAmount: 20, vatAmount: 4, entityId: shared.id });
    const iT = await inv({ party: "PR Test Paint", supplierId: s2.id, reference: "PRW-1", netAmount: 30, vatAmount: 6, entityId: tws.id });
    const iN = await inv({ party: "PR Test Paint", supplierId: s2.id, reference: "PRN-1", netAmount: 5, vatAmount: 1, entityId: null });
    made.ci.push(iS.id, iT.id, iN.id);
    r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-11", items: [{ invoiceId: iS.id }] });
    ok(r.status === 400 && /bank account/.test((await json(r)).error), "a run has to say which bank account pays it");
    d = await json(await a(`/api/finance/payment-runs/candidates?payOn=2026-12-11&entityId=${made.entity.id}`));
    ok(d.lines.some(l => l.invoiceId === iS.id) && !d.lines.some(l => l.invoiceId === iT.id) && !d.lines.some(l => l.invoiceId === iN.id), "a run offers the companies sharing that account, never TWS's own");
    ok(d.noCompany?.count >= 1 && d.accounts?.some(x => x.id === made.entity.id && x.companies.some(c => c.id === shared.id)) && d.accounts.some(x => x.id === tws.id), "it lists each bank account, and says how many have no company set");
    d = await json(await a(`/api/finance/payment-runs/candidates?payOn=2026-12-11&entityId=${tws.id}`));
    ok(d.lines.some(l => l.invoiceId === iT.id) && !d.lines.some(l => l.invoiceId === iS.id), "TWS's run offers only TWS's invoices");
    r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-11", entityId: made.entity.id, items: [{ invoiceId: iS.id }, { invoiceId: iT.id }] });
    ok(r.status === 400 && /different bank account/.test((await json(r)).error), "a TWS invoice can't go on another account's run");
    r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-11", entityId: made.entity.id, items: [{ invoiceId: iN.id }] });
    ok(r.status === 400 && /no company set/.test((await json(r)).error), "nor can one with no company set");
    r = await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-11", entityId: shared.id, items: [{ invoiceId: iS.id }] });
    d = await json(r);
    if (d.id) made.runs.push(d.id);
    const sharedRun = await db.paymentRun.findUnique({ where: { id: d.id ?? 0 } });
    ok(r.status === 201 && sharedRun?.entityId === made.entity.id, "picking a company that shares an account makes the run for that account");
    r = await send(a, `/api/finance/payment-runs/${d.id}`, "PATCH", { items: [{ invoiceId: iS.id }, { invoiceId: iT.id }] });
    ok(r.status === 400 && /different bank account/.test((await json(r)).error), "and a TWS invoice can't be added to it later");
    await db.companyInvoice.update({ where: { id: iS.id }, data: { entityId: tws.id } });
    r = await send(a, `/api/finance/payment-runs/${d.id}/paid`, "POST");
    ok(r.status === 409 && (await db.paymentRun.findUnique({ where: { id: d.id } })).status === "draft", "if an invoice is moved to TWS after, the run won't be paid until it's taken off");
    await a(`/api/finance/payment-runs/${d.id}`, { method: "DELETE" });

    // ── A draft can be thrown away ───────────────────────────────────────────
    const i5 = await inv({ party: "PR Test Paint", supplierId: s2.id, reference: "PRP-3", netAmount: 5, vatAmount: 1 });
    made.ci.push(i5.id);
    d = await json(await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-11", entityId: made.entity.id, items: [{ invoiceId: i5.id }] }));
    if (d.id) made.runs.push(d.id);
    ok((await a(`/api/finance/payment-runs/${d.id}`, { method: "DELETE" })).status === 200 && !(await db.paymentRun.findUnique({ where: { id: d.id } })), "a draft can be deleted");
    d = await json(await a("/api/finance/payment-runs"));
    ok(d.some?.(x => x.id === run1 && x.status === "paid" && x.count === 3 && x.suppliers === 2 && x.remitted === 0), "the list shows each run, its suppliers and remittances still to send");
  } finally {
    if (made.runs.length) await db.paymentRun.deleteMany({ where: { id: { in: made.runs } } });
    if (made.ci.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }); }
    if (made.sup.length) await db.supplier.deleteMany({ where: { id: { in: made.sup } } });
    if (made.ents.length) await db.entity.deleteMany({ where: { id: { in: made.ents } } });
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } });
  }
});
