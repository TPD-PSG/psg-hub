import { run } from "./lib.mjs";

// Round 5 audit, step 1 (13 Dec 2026): approval limits, approving payment runs, bank details checked by
// someone else before the Wise file pays them, our own bank details admin-only, edits that send an
// invoice back for approval, crew VAT confirmed by Finance, remittances only to known addresses.
// Nothing here sends email or touches Wise.
export default () => run("approval-limits", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const KEYS = ["finance.payAlone", "finance.approvalLimits", "finance.ownerLimit", "finance.approvalLimitsLog"];
  const saved = await db.setting.findMany({ where: { key: { in: KEYS } } });
  const made = { ci: [], runs: [], sup: [], entity: null, users: [], crew: [], bankBefore: null };
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const C = await import("../lib/approvalLimitsCore.ts");
    const rules = C.rulesFrom({ payAlone: "[1]", limits: '{"2":500}', ownerLimit: "300" });
    ok(C.limitOf(rules, { id: 1, role: "admin" }) === Infinity && C.limitOf(rules, { id: 2, role: "member" }) === 500, "people who pay alone have no limit; others have their own");
    ok(C.limitOf(rules, { id: 3, role: "member" }) === 0 && C.limitOf(rules, { id: 3, role: "member" }, true) === 300, "no limit set: can't approve, except as a budget owner up to the owner limit");
    ok(C.limitOf(rules, { id: 9, role: "admin" }) === 0, "once the list is saved, an admin not on it isn't paying alone");
    ok(C.paysAlone(C.rulesFrom({}), { id: 9, role: "admin" }) && !C.paysAlone(C.rulesFrom({}), { id: 9, role: "member" }), "before the list is saved, admins pay alone");
    ok(C.approvalOutcome(rules, { id: 2, role: "member" }, 400).result === "approved", "within the limit: approved");
    const over = C.approvalOutcome(rules, { id: 2, role: "member" }, 900);
    ok(over.result === "ok" && over.limit === 500, "over it: an OK that waits for someone whose limit covers it");
    ok(C.approvalOutcome(rules, { id: 2, role: "member" }, 10, { madeBy: 2 }).result === "refused", "nobody approves what they made themselves");
    ok(C.approvalOutcome(rules, { id: 1, role: "admin" }, 10, { madeBy: 1 }).result === "approved", "unless they can pay alone");
    ok(C.approvalOutcome(rules, { id: 2, role: "member" }, 900, { okBy: 2 }).result === "refused", "and nobody OKs the same thing twice");
    ok(C.rulesFrom({ payAlone: "nonsense", limits: "{bad", ownerLimit: "" }).ownerLimit === C.DEFAULT_OWNER_LIMIT, "bad settings fall back to the defaults");

    // ── People: Toby-like admin, two Finance staff ───────────────────────────
    const fin = JSON.stringify({ modules: ["productions", "finance"], allProductions: false });
    await db.user.update({ where: { id: member.id }, data: { permissions: fin } });
    const hash = (await db.user.findUnique({ where: { id: member.id }, select: { passwordHash: true } })).passwordHash;
    const f2 = await db.user.create({ data: { email: "zz-approval-fin2@example.test", name: "ZZ Example Finance Two", role: "member", permissions: fin, passwordHash: hash } });
    made.users.push(f2.id);
    const a = await login(admin.email), m = await login(member.email), m2 = await login(f2.email);

    // ── Admins set the limits ────────────────────────────────────────────────
    ok((await send(m, "/api/admin/approval-limits", "PUT", { payAlone: [member.id], limits: {}, ownerLimit: 0 })).status === 403, "only admins set approval limits");
    let r = await send(a, "/api/admin/approval-limits", "PUT", { payAlone: [], limits: {}, ownerLimit: 100 });
    ok(r.status === 400, "someone always has to be able to pay alone");
    r = await send(a, "/api/admin/approval-limits", "PUT", { payAlone: [admin.id], limits: { [member.id]: 100, [f2.id]: 1000 }, ownerLimit: 250 });
    let d = await json(r);
    ok(r.status === 200 && d.people?.find(p => p.id === admin.id)?.payAlone && d.people.find(p => p.id === member.id)?.limit === 100, "the admin pays alone; Finance staff get their own limits");
    ok(d.history?.[0]?.what.includes("limit"), "the change is kept");

    // ── Typed-in invoices wait for someone else ──────────────────────────────
    made.entity = await db.entity.create({ data: { name: "ZZ Example AL company", slug: "zz-example-al-co" } });
    const sup = await db.supplier.create({ data: { name: "ZZ Example AL Timber", email: "accounts@al-timber.example.test", phone: "0100 000 000" } });
    made.sup.push(sup.id);
    r = await send(m, "/api/invoices", "POST", { type: "purchase", supplierId: sup.id, description: "ZZ Example AL", netAmount: 40, vatAmount: 8, entityId: made.entity.id, status: "received" });
    const typed = await json(r);
    if (typed.id) made.ci.push(typed.id);
    ok(r.status === 200 && typed.approval === "waiting" && typed.typedById === member.id, "Finance staff's typed-in invoice waits for approval");
    r = await send(m, `/api/invoice-approvals/${typed.id}`, "POST", { action: "approve" });
    ok(r.status === 403 && /someone else/.test((await json(r)).error), "they can't approve what they typed in, even within their limit");
    r = await send(m2, `/api/invoice-approvals/${typed.id}`, "POST", { action: "approve" });
    ok(r.status === 200 && (await json(r)).approval === "approved", "someone else whose limit covers it approves it");
    r = await send(a, "/api/invoices", "POST", { type: "purchase", supplierId: sup.id, description: "ZZ Example AL admin", netAmount: 5000, vatAmount: 0, entityId: made.entity.id, status: "received" });
    const adminTyped = await json(r);
    if (adminTyped.id) made.ci.push(adminTyped.id);
    ok(adminTyped.approval === "approved", "someone who can pay alone has theirs approved as they type it");

    // ── Over a limit: an OK, then someone whose limit covers it ──────────────
    const big = await db.companyInvoice.create({ data: { type: "purchase", kind: "invoice", party: sup.name, supplierId: sup.id, description: "ZZ Example AL big", netAmount: 500, vatAmount: 100, status: "received", approval: "waiting", entityId: made.entity.id } });
    made.ci.push(big.id);
    r = await send(m, `/api/invoice-approvals/${big.id}`, "POST", { action: "approve" });
    d = await db.companyInvoice.findUnique({ where: { id: big.id } });
    ok(r.status === 200 && d.approval === "waiting" && d.okById === member.id, "over their £100 limit, it's OK'd and still waiting");
    ok((await db.notification.count({ where: { userId: f2.id, link: "/approve-invoices" } })) > 0 && !(await db.notification.count({ where: { userId: member.id, link: "/approve-invoices", title: { contains: "£600" } } })), "the people whose limit covers it are asked, not the person who OK'd it");
    r = await send(m, `/api/invoice-approvals/${big.id}`, "POST", { action: "approve" });
    ok(r.status === 403, "the same person can't OK it twice");
    r = await send(m2, `/api/invoice-approvals/${big.id}`, "POST", { action: "approve" });
    ok(r.status === 200 && (await db.companyInvoice.findUnique({ where: { id: big.id } })).approval === "approved", "someone with a £1,000 limit approves it");
    const huge = await db.companyInvoice.create({ data: { type: "purchase", kind: "invoice", party: sup.name, supplierId: sup.id, description: "ZZ Example AL huge", netAmount: 4000, vatAmount: 0, status: "received", approval: "waiting", entityId: made.entity.id } });
    made.ci.push(huge.id);
    r = await send(m, "/api/invoices/bulk", "POST", { action: "approve", ids: [huge.id] });
    d = await json(r);
    ok(d.done === 0 && d.skipped?.[0]?.why.includes("limit"), "approving several at once also keeps to the limit");

    // ── Payment runs need approving ──────────────────────────────────────────
    r = await send(m, "/api/finance/payment-runs", "POST", { payOn: "2026-12-18", entityId: made.entity.id, items: [{ invoiceId: typed.id }, { invoiceId: big.id }] });
    d = await json(r);
    if (d.id) made.runs.push(d.id);
    const runId = d.id;
    let run1 = await json(await a(`/api/finance/payment-runs/${runId}`));
    ok(r.status === 201 && !run1.approvedAt, "a run Finance staff make isn't approved");
    r = await m(`/api/finance/payment-runs/${runId}/wise`);
    ok(r.status === 409 && /Approve/.test((await json(r)).error), "no Wise file until it's approved");
    ok((await send(m, `/api/finance/payment-runs/${runId}/paid`, "POST")).status === 409, "nor can it be marked paid");
    r = await send(m, `/api/finance/payment-runs/${runId}/approve`, "POST");
    ok(r.status === 403, "its maker can't approve it");
    r = await send(m2, `/api/finance/payment-runs/${runId}/approve`, "POST");
    ok(r.status === 200 && (await json(r)).approvedAt, "someone else whose limit covers the total approves it");
    r = await send(m, `/api/finance/payment-runs/${runId}`, "PATCH", { items: [{ invoiceId: typed.id }, { invoiceId: big.id, amount: 300 }] });
    ok(r.status === 200 && !(await json(r)).approvedAt, "changing what it pays takes the approval off");
    await send(m2, `/api/finance/payment-runs/${runId}/approve`, "POST");

    // ── Bank details: checked by someone else first ──────────────────────────
    r = await send(m, `/api/finance/suppliers/${sup.id}/bank`, "PUT", { accountName: "ZZ Example AL Timber", sortCode: "11-22-33", accountNumber: "12345678", receiverType: "BUSINESS" });
    ok(r.status === 200 && (await json(r)).bank?.needsCheck, "bank details Finance staff type in need checking");
    run1 = await json(await m(`/api/finance/payment-runs/${runId}`));
    ok(run1.holds?.includes(sup.name), "the run says who's holding up the Wise file");
    r = await m(`/api/finance/payment-runs/${runId}/wise`);
    ok(r.status === 409 && /Check the bank details/.test((await json(r)).error), "the Wise file waits for the check");
    r = await send(m, `/api/finance/suppliers/${sup.id}/bank`, "POST", { checked: true });
    ok(r.status === 403, "whoever typed them can't tick their own check");
    r = await send(m2, `/api/finance/suppliers/${sup.id}/bank`, "POST", { checked: true });
    ok(r.status === 200 && !(await json(r)).bank?.needsCheck, "someone else ticks it");
    r = await m(`/api/finance/payment-runs/${runId}/wise`);
    const csv = await r.text();
    ok(r.status === 200 && csv.includes("12345678") && (await db.paymentRun.findUnique({ where: { id: runId } })).wiseAt, "then the Wise file is made, and when it was made is kept");
    r = await send(a, `/api/finance/suppliers/${sup.id}/bank`, "PUT", { accountName: "ZZ Example AL Timber", sortCode: "11-22-44", accountNumber: "87654321", receiverType: "BUSINESS" });
    ok(r.status === 200 && !(await json(r)).bank?.needsCheck, "someone who can pay alone has their own change checked as they make it");

    // ── Editing an approved invoice ──────────────────────────────────────────
    r = await send(m, `/api/invoices/${typed.id}`, "PUT", { netAmount: 45, vatAmount: 9 });
    d = await json(r);
    ok(r.status === 200 && d.approval === "waiting", "changing an approved invoice's amount sends it back for approval");
    ok(!(await db.paymentRun.findUnique({ where: { id: runId } })).approvedAt, "and the run it's on needs approving again");
    r = await send(m2, `/api/finance/payment-runs/${runId}/approve`, "POST");
    ok(r.status === 409 && /needs approving again/.test((await json(r)).error), "the run can't be approved while an invoice on it isn't");
    await send(m2, `/api/invoice-approvals/${typed.id}`, "POST", { action: "approve" });
    ok((await send(m2, `/api/finance/payment-runs/${runId}/approve`, "POST")).status === 200, "once it's approved again, so can the run");
    await db.supplierBank.update({ where: { supplierId: sup.id }, data: { checkedAt: new Date() } });
    ok((await send(a, `/api/finance/payment-runs/${runId}/paid`, "POST")).status === 200, "an approved run is marked paid");
    r = await a(`/api/finance/payment-runs/${runId}/wise`);
    ok(r.status === 409 && /twice/.test((await json(r)).error), "after it's paid, the Wise file can't be made again");

    // ── Remittances only to addresses we have ────────────────────────────────
    const key = (await json(await a(`/api/finance/payment-runs/${runId}`))).groups?.[0]?.key;
    r = await send(a, `/api/finance/payment-runs/${runId}/remittances`, "POST", { emails: [{ key, to: "someone@elsewhere.example.test", subject: "Paid", body: "Paid" }] });
    ok(r.status === 400 && /isn't an address we have/.test((await json(r)).error), "a remittance can't go to a stranger's address");

    // ── Our own bank details ─────────────────────────────────────────────────
    made.bankBefore = await db.entity.findUnique({ where: { id: made.entity.id }, select: { bankSortCode: true, bankAccountNumber: true, bankAccountName: true, bankIban: true } });
    const banks = (await json(await m("/api/finance/invoice-settings"))).banks ?? [];
    const mine = banks.map(b => (b.entityId === made.entity.id ? { ...b, accountName: "ZZ Example", sortCode: "99-88-77", accountNumber: "11112222" } : b));
    r = await send(m, "/api/finance/invoice-settings", "PUT", { banks: mine });
    ok(r.status === 403 && !(await db.entity.findUnique({ where: { id: made.entity.id } })).bankSortCode, "Finance staff can't change our bank details on invoices");
    r = await send(a, "/api/finance/invoice-settings", "PUT", { banks: mine });
    ok(r.status === 200 && (await db.entity.findUnique({ where: { id: made.entity.id } })).bankSortCode === "99-88-77", "an admin can");
    const change = await db.entityBankChange.findFirst({ where: { entityId: made.entity.id }, orderBy: { id: "desc" } });
    ok(change?.after?.includes("2222") && !change.after.includes("11112222") && change.byId === admin.id, "the change is kept, with only the last 4 digits");
    r = await send(m, "/api/finance/invoice-settings", "PUT", { footer: (await json(await m("/api/finance/invoice-settings"))).footer, banks: (await json(await m("/api/finance/invoice-settings"))).banks });
    ok(r.status === 200, "Finance staff can still save the other settings when the bank details aren't touched");

    // ── Crew VAT ─────────────────────────────────────────────────────────────
    const crew = await db.crew.create({ data: { name: "ZZ Example AL Crew", email: "zz-al-crew@example.test", workerType: "crew", discipline: "Stage" } });
    made.crew.push(crew.id);
    await db.crewSelfBillAgreement.create({ data: { crewId: crew.id, wording: "ZZ", wordingVersion: "zz", signedName: crew.name, vatRegistered: true, vatNumber: "GB123456789" } });
    d = await json(await a("/api/crew/self-billing"));
    ok(d.people?.find(p => p.id === crew.id)?.vatPending === true, "VAT they say they're registered for waits for Finance to confirm");
    r = await send(a, "/api/crew/self-billing", "POST", { confirmVat: crew.id });
    ok(r.status === 200 && (await json(r)).people?.find(p => p.id === crew.id)?.vatPending === false, "Finance confirms it once they've checked with HMRC");

    // ── Suppliers with bank history are kept ─────────────────────────────────
    r = await a(`/api/suppliers/${sup.id}`, { method: "DELETE" });
    ok(r.status === 409 && (await db.supplier.findUnique({ where: { id: sup.id } })), "a supplier that's had bank details can't be deleted");
  } finally {
    if (made.runs.length) await db.paymentRun.deleteMany({ where: { id: { in: made.runs } } });
    if (made.ci.length) {
      await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } });
      await db.invoiceHistory?.deleteMany?.({ where: { invoiceId: { in: made.ci } } }).catch(() => {});
      await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    }
    if (made.crew.length) await db.crew.deleteMany({ where: { id: { in: made.crew } } });
    if (made.sup.length) { await db.supplierBankChange.deleteMany({ where: { supplierId: { in: made.sup } } }); await db.supplier.deleteMany({ where: { id: { in: made.sup } } }); }
    if (made.entity) { await db.entityBankChange.deleteMany({ where: { entityId: made.entity.id } }); await db.entity.delete({ where: { id: made.entity.id } }); }
    if (made.users.length) { await db.notification.deleteMany({ where: { userId: { in: made.users } } }); await db.user.deleteMany({ where: { id: { in: made.users } } }); }
    // Put the settings back as they were
    await db.setting.deleteMany({ where: { key: { in: KEYS } } });
    for (const s of saved) await db.setting.create({ data: { key: s.key, value: s.value } });
  }
});
