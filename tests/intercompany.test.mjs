import { run } from "./lib.mjs";

// Inter-company charges (11 Dec 2026): PSG ↔ TWS. Stage 1: the rules and settings, every change dated.
// Leaves the settings row as it found it and deletes the rules it made.
export default () => run("intercompany", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { rules: [], fin: null, month: null };
  const hadSettings = await db.icSettings.findUnique({ where: { id: 1 } });
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const C = await import("../lib/intercompanyCore.ts");
    ok("error" in C.readRule({ kind: "staff", name: "Ops", amount: 3000 }), "a shared person needs a share");
    ok("error" in C.readRule({ kind: "bill", name: "Electricity", percent: 60 }), "a bill rule needs a supplier or a name to match");
    ok("error" in C.readRule({ kind: "fixed", name: "Rent", amount: 100, vatRate: 17.5 }), "VAT is 20, 5 or 0");
    ok("error" in C.readRule({ kind: "fixed", name: "Rent", amount: 100, salesNominal: "12" }), "Sage codes are 4 to 8 digits");
    const s = C.readRule({ kind: "staff", name: "Ops manager", amount: "£3,000", percent: "40%", from: "PSG" });
    ok(!("error" in s) && s.amount === 3000 && s.percent === 40 && s.vatRate === 20 && s.matchText === null, "pounds and % typed with signs are read; VAT defaults to 20%");
    ok(C.monthlyAmount(s) === 1200 && C.ruleTerms(s) === "40% of £3,000.00 a month", "a shared person comes to their share of the monthly cost");
    ok(C.monthlyAmount({ kind: "bill", percent: 60 }) === null, "a bill rule varies with the bills");
    ok(C.changeText({ percent: 40, amount: 3000 }, { percent: 35, amount: 3000 }) === "share 40% → 35%", "a change says what changed");
    ok(C.idList("[3,3,\"x\",4]").join() === "3,4", "approver lists keep whole ids once");

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await f("/api/finance/intercompany/rules")).status === 403, "a freelancer can't see the rules");
    ok((await m("/api/finance/intercompany/rules")).status === 403, "nor can staff without Finance");
    ok((await send(m, "/api/finance/intercompany/rules", "POST", { kind: "fixed", name: "Rent", amount: 1 })).status === 403, "or add one");
    const finPerms = JSON.stringify({ modules: ["finance"], allProductions: false });
    await db.user.update({ where: { id: member.id }, data: { permissions: finPerms } });
    const fm = await login(member.email);
    let d = await json(await fm("/api/finance/intercompany/rules"));
    ok(Array.isArray(d.rules) && d.canEdit === true && d.canAdmin === false, "Finance staff see the rules and can edit them, but not the approvers");
    ok((await send(fm, "/api/finance/intercompany/settings", "PUT", { payByDays: 14 })).status === 403, "only an admin changes the settings (who approves)");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["finance"], allProductions: false, financeViewOnly: true }) } });
    const vm = await login(member.email);
    ok((await send(vm, "/api/finance/intercompany/rules", "POST", { kind: "fixed", name: "Rent", amount: 1 })).status === 403, "view-only Finance can't add a rule");

    // ── Rules ────────────────────────────────────────────────────────────────
    let r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "staff", name: "IC test person", amount: 3000, percent: 40, from: "PSG" });
    const staff = await json(r); made.rules.push(staff.id);
    ok(r.status === 201 && staff.percent === 40 && staff.vatRate === 20, "a shared person is added");
    r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "bill", name: "IC test electricity", matchText: "IC Test Power", percent: 60 });
    const bill = await json(r); made.rules.push(bill.id);
    ok(r.status === 201 && bill.amount === null && bill.matchText === "IC Test Power", "a bill rule is added (no amount kept)");
    ok((await send(a, "/api/finance/intercompany/rules", "POST", { kind: "ads", name: "IC ads" })).status === 400, "an ads rule needs a brand");
    r = await send(a, `/api/finance/intercompany/rules/${staff.id}`, "PATCH", { percent: 35, kind: "fixed" });
    const ch = await json(r);
    ok(r.status === 200 && ch.percent === 35 && ch.kind === "staff", "a rule is changed; its kind stays");
    const log = await db.icRuleChange.findMany({ where: { ruleId: staff.id }, orderBy: { id: "asc" } });
    ok(log.length === 2 && log[0].text === "Added" && log[1].text === "share 40% → 35%" && log[1].at && log[1].byId === admin.id, "each change is dated, with who made it");
    await send(a, `/api/finance/intercompany/rules/${staff.id}`, "PATCH", { percent: 35 });
    ok((await db.icRuleChange.count({ where: { ruleId: staff.id } })) === 2, "saving with nothing changed logs nothing");
    ok((await send(a, `/api/finance/intercompany/rules/${bill.id}`, "DELETE")).status === 200, "a rule is removed");
    d = await json(await a("/api/finance/intercompany/rules"));
    ok(!d.rules.some(x => x.id === bill.id) && (await db.icRule.findUnique({ where: { id: bill.id } }))?.archived === true, "removed rules are kept, archived, out of the list");
    ok(d.changes.some(c => c.rule === "IC test electricity" && c.text === "Removed"), "the removal is in the change log");

    // ── Settings ─────────────────────────────────────────────────────────────
    ok((await send(a, "/api/finance/intercompany/settings", "PUT", { psgApprovers: [free.id] })).status === 400, "a freelancer can't be an approver");
    ok((await send(a, "/api/finance/intercompany/settings", "PUT", { payByDays: 500 })).status === 400, "pay-by days are 0 to 120");
    r = await send(a, "/api/finance/intercompany/settings", "PUT", { psgApprovers: [admin.id], twsApprovers: [member.id], financeUserId: member.id, payByDays: 21 });
    const st = await json(r);
    ok(r.status === 200 && st.psgApprovers.join() === String(admin.id) && st.payByDays === 21, "an admin names the approvers, finance person and pay-by days");
    ok((await db.icRuleChange.findFirst({ where: { ruleId: null }, orderBy: { id: "desc" } }))?.text.includes("pay by"), "settings changes are logged too");

    // ── Stage 2: the month ───────────────────────────────────────────────────
    ok(C.calcLine(3000, 40, 20).net === 1200 && C.calcLine(3000, 40, 20).vat === 240 && C.calcLine(99.99, null, 0).vat === 0, "a line is the share of its base, with VAT on top");
    const T = C.totals([{ from: "PSG", net: 1000, vat: 200 }, { from: "PSG", net: 500, vat: 100 }, { from: "TWS", net: 250, vat: 50 }]);
    ok(T.psg.gross === 1800 && T.tws.gross === 300 && T.owes === "TWS" && T.netDue === 1500, "totals each way, and TWS owes PSG the difference");
    ok(C.totals([]).owes === null && C.ukMonth(new Date("2026-11-30T23:30:00Z")) === "2026-11" && C.ukMonth(new Date("2026-07-31T23:30:00Z")) === "2026-08", "the month is the UK month (summer time counted)");
    // Use a month far back so no real month is touched
    const TM = "2001-01";
    made.month = TM;
    await db.icMonth.deleteMany({ where: { partner: "TWS", month: TM } });
    r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "fixed", name: "IC test rent", amount: 1500, from: "PSG", salesNominal: "4900", purchaseNominal: "7100" });
    const rent = await json(r); made.rules.push(rent.id);
    r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "staff", name: "IC test workshop hand", amount: 2000, percent: 10, from: "TWS" });
    const hand = await json(r); made.rules.push(hand.id);
    d = await json(await a(`/api/intercompany/months?month=${TM}`));
    ok(d.drafted === false, "a month not yet drafted says so");
    ok((await send(fm, "/api/finance/intercompany/months", "POST", { month: "2999-01" })).status === 400, "future months can't be drafted");
    ok((await send(vm, "/api/finance/intercompany/months", "POST", { month: TM })).status === 403, "view-only Finance can't draft");
    r = await send(a, "/api/finance/intercompany/months", "POST", { month: TM });
    ok(r.status === 201, "a month is drafted from the rules");
    ok((await send(a, "/api/finance/intercompany/months", "POST", { month: TM })).status === 200, "drafting it again changes nothing");
    d = await json(await a(`/api/intercompany/months?month=${TM}`));
    const L = n => d.lines?.find(l => l.name === n);
    ok(L("IC test rent")?.net === 1500 && L("IC test rent")?.vat === 300 && L("IC test rent")?.salesNominal === "4900" && L("IC test rent")?.ruleId === rent.id, "a fixed rule's line: the amount, 20% VAT, its Sage codes, linked to its rule");
    ok(L("IC test person")?.net === 1050 && L("IC test person")?.base === 3000 && L("IC test person")?.percent === 35, "a shared person's line: their share of the cost");
    ok(L("IC test workshop hand")?.from === "TWS" && L("IC test workshop hand")?.net === 200, "TWS's charges go the other way");
    ok(d.totals?.tws?.gross === 240 && d.totals?.owes === "TWS", "totals and who owes whom");
    // one-offs
    ok((await send(a, `/api/finance/intercompany/months/${TM}/lines`, "POST", { from: "PSG", name: "Van hire", amount: 80 })).status === 400, "a one-off needs a note");
    ok((await send(vm, `/api/finance/intercompany/months/${TM}/lines`, "POST", { from: "PSG", name: "Van hire", amount: 80, note: "x" })).status === 403, "view-only Finance can't add one");
    r = await send(fm, `/api/finance/intercompany/months/${TM}/lines`, "POST", { from: "PSG", name: "Van hire", amount: "£80", note: "Moved TWS set to the yard", vatRate: 20 });
    const one = await json(r);
    ok(r.status === 201 && one.net === 80 && one.vat === 16 && one.source === "oneoff" && one.createdBy, "a one-off line is added with its note and who added it");
    // redraft follows the rules and keeps one-offs
    await send(a, `/api/finance/intercompany/rules/${rent.id}`, "PATCH", { amount: 1600 });
    r = await send(a, `/api/finance/intercompany/months/${TM}`, "POST", { action: "redraft" });
    d = await json(await a(`/api/intercompany/months?month=${TM}`));
    ok(r.status === 200 && L("IC test rent")?.net === 1600 && L("Van hire")?.net === 80, "a redraft takes today's rules and keeps one-offs");
    ok((await a(`/api/finance/intercompany/lines/${L("IC test rent").id}`, { method: "DELETE" })).status === 400, "a rule's line can't be taken off on its own");
    ok((await a(`/api/finance/intercompany/lines/${one.id}`, { method: "DELETE" })).status === 200, "a one-off can");
    // locked once it isn't a draft
    await db.icMonth.update({ where: { month_partner: { month: TM, partner: "TWS" } }, data: { status: "approved" } });
    ok((await send(a, `/api/finance/intercompany/months/${TM}`, "POST", { action: "redraft" })).status === 409, "an approved month can't be redrafted");
    ok((await send(a, `/api/finance/intercompany/months/${TM}/lines`, "POST", { from: "PSG", name: "X", amount: 1, note: "x" })).status === 409, "or have lines added");

    // ── Stage 3: bills and ad spend ──────────────────────────────────────────
    ok(C.prevMonth("2027-01") === "2026-12" && C.prevMonth("2026-12") === "2026-11", "last month, across a new year");
    ok(C.billMatches({ supplierId: null, matchText: "British Gas" }, { name: "British Gas Business Ltd" }) && C.billMatches({ supplierId: null, matchText: "BGAS01" }, { name: "x", account: "bgas01" }) && !C.billMatches({ supplierId: null, matchText: "Gas" }, { name: "British Gas" }), "bills match by the start of the supplier name or the Sage account code");
    ok(C.billMatches({ supplierId: 7, matchText: null }, { supplierId: 7, name: "Anything" }), "or by the supplier picked");
    const csv = C.readSageBills([["Type", "Account Reference", "Date", "Reference", "Details", "Net Amount"], ["PI", "BGAS01", "05/12/2026", "INV9", "Electric Nov", "1,000.00"], ["SI", "CUST", "05/12/2026", "S1", "", "50"], ["PC", "BGAS01", "06/12/2026", "CR1", "", "100"]]);
    ok(!("error" in csv) && csv.bills.length === 2 && csv.skipped === 1 && csv.bills[0].net === 1000 && csv.bills[1].net === -100, "a Sage CSV keeps purchase invoices and credits (as minus), skips the rest");
    ok("error" in C.readSageBills([["Supplier", "Date"], ["x", "y"]]), "a CSV without a net amount says so");
    ok(C.readDay("05/12/2026")?.toISOString().startsWith("2026-12-05") && C.readDay("2026-12-05")?.getUTCDate() === 5, "Sage dates are read");

    const CM = C.ukMonth();
    const hadCurrent = await db.icMonth.findUnique({ where: { month_partner: { month: CM, partner: "TWS" } } });
    if (hadCurrent) results.push(`SKIP  ${CM} is already drafted here, so the bill and ad spend checks were skipped`);
    else {
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: null, noCompanyIsPsg: true } });
      const sup = await db.supplier.create({ data: { name: "IC Test Power Ltd", accountRef: "ICTPOW" } });
      made.sup = sup.id;
      r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "bill", name: "IC test electricity", supplierId: sup.id, percent: 60 });
      const elec = await json(r); made.rules.push(elec.id);
      r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "mkt_tool", name: "IC test tools", matchText: "IC Test Social", percent: 30 });
      made.rules.push((await json(r)).id);
      const brand = await db.marketingBrand.create({ data: { name: "IC test brand" } });
      made.brand = brand.id;
      r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "ads", name: "IC test ads", brandId: brand.id });
      made.rules.push((await json(r)).id);
      const PM = C.prevMonth(CM);
      await db.marketingAdSpend.createMany({ data: [{ brandId: brand.id, day: `${PM}-03`, cost: 40.5 }, { brandId: brand.id, day: `${PM}-20`, cost: 9.5 }, { brandId: brand.id, day: `${CM}-01`, cost: 999 }] });
      const bill = o => db.companyInvoice.create({ data: { type: "purchase", kind: "invoice", description: "IC test", status: "received", issueDate: new Date(), ...o } });
      const b1 = await bill({ party: "IC Test Power Ltd", supplierId: sup.id, reference: "ICP-1", netAmount: 500, vatAmount: 100 });
      const b2 = await bill({ party: "IC Test Socialpilot", reference: "ICS-1", netAmount: 100, vatAmount: 20 });
      const b3 = await bill({ party: "IC Test Power Ltd", supplierId: sup.id, reference: "ICP-OLD", netAmount: 777, issueDate: new Date("2020-01-05") });
      const b4 = await bill({ party: "IC Test Power Ltd", supplierId: sup.id, reference: "ICP-VOID", netAmount: 50, status: "void", voidedAt: new Date() });
      made.ci = [b1.id, b2.id, b3.id, b4.id];
      await send(a, "/api/finance/intercompany/months", "POST", { month: CM });
      d = await json(await a(`/api/intercompany/months?month=${CM}`));
      const by = k => d.lines?.filter(l => l.sourceId === k && l.source === "invoice") ?? [];
      ok(by(b1.id)[0]?.net === 300 && by(b1.id)[0]?.base === 500 && by(b1.id)[0]?.vat === 60 && by(b1.id)[0]?.sourceRef === "ICP-1", "a bill filed in the Hub shows TWS's share straight away (60% of £500)");
      ok(by(b2.id)[0]?.net === 30 && by(b2.id)[0]?.kind === "mkt_tool", "a marketing tool bill, matched by name, at its %");
      ok(!by(b3.id).length && !by(b4.id).length, "old bills and void ones aren't added");
      const ads = d.lines?.find(l => l.source === "ads" && l.name === "IC test ads");
      ok(ads?.net === 50 && ads?.vat === 10 && ads?.from === "PSG", "last month's ad spend for the brand, at cost");
      d = await json(await a(`/api/intercompany/months?month=${CM}`));
      ok(d.lines.filter(l => l.sourceId === b1.id && l.source === "invoice").length === 1, "opening it again doesn't add a bill twice");
      // leave a bill out; it isn't added again; put it back
      const l1 = by(b1.id)[0];
      ok((await a(`/api/finance/intercompany/lines/${l1.id}`, { method: "DELETE" })).status === 200, "a bill is left out");
      d = await json(await a(`/api/intercompany/months?month=${CM}`));
      ok(d.lines.filter(l => l.sourceId === b1.id && l.source === "invoice").length === 1 && d.lines.find(l => l.id === l1.id)?.excluded === true, "it stays listed as left out, and isn't added again");
      const before = d.totals.psg.net;
      ok((await send(a, `/api/finance/intercompany/lines/${l1.id}`, "PATCH", { action: "restore" })).status === 200, "it can be put back");
      d = await json(await a(`/api/intercompany/months?month=${CM}`));
      ok(d.totals.psg.net === Math.round((before + 300) * 100) / 100, "left-out lines don't count in the totals");
      // Sage upload
      const sageCsv = "Type,Account Reference,Account Name,Date,Reference,Details,Net Amount\nPI,ICTPOW,IC Test Power Ltd,02/12/2026,ICP-SAGE,Electric,200.00\nPI,ICTPOW,IC Test Power Ltd,02/12/2026,ICP-1,Electric,500.00\nPI,OTHER,Someone Else,02/12/2026,X1,,80\nSI,C1,Client,02/12/2026,S1,,10";
      ok((await send(vm, `/api/finance/intercompany/months/${CM}/sage`, "POST", { text: sageCsv })).status === 403, "view-only Finance can't upload");
      r = await send(a, `/api/finance/intercompany/months/${CM}/sage`, "POST", { text: sageCsv });
      const up = await json(r);
      ok(r.status === 200 && up.added === 1 && up.already === 1 && up.unmatched.length === 1 && up.skipped === 1, "a Sage upload adds matched bills, skips ones already on (same reference), lists the unmatched");
      d = await json(await a(`/api/intercompany/months?month=${CM}`));
      ok(d.lines.find(l => l.source === "sage")?.net === 120, "the Sage bill's share is on the month");
      r = await send(a, `/api/finance/intercompany/months/${CM}/sage`, "POST", { text: sageCsv });
      ok((await json(r)).added === 0, "uploading the same file again adds nothing");
    }

    // ── Stage 4: approval ────────────────────────────────────────────────────
    const AM = "2001-02", BM = "2001-03";
    made.more = [AM, BM];
    await db.icMonth.deleteMany({ where: { partner: "TWS", month: { in: made.more } } });
    await send(a, "/api/finance/intercompany/settings", "PUT", { psgApprovers: [admin.id, member.id], twsApprovers: [member.id], payByDays: 21 });
    await send(a, "/api/finance/intercompany/months", "POST", { month: AM });
    const ap = (who, month, company, action = "approve") => send(who, `/api/intercompany/months/${month}`, "POST", { action, company });
    const view = async (who, month) => json(await who(`/api/intercompany/months?month=${month}`));
    d = await view(m, AM);
    ok(d.drafted === true && d.canEdit === false && d.me?.approverFor?.join() === "PSG,TWS", "an approver without Finance can open the month, to approve, but not edit it");
    ok((await f(`/api/intercompany/months?month=${AM}`)).status === 403, "a freelancer can't see it");
    ok((await ap(f, AM, "PSG")).status === 403, "or approve it");
    ok((await ap(a, AM, "TWS")).status === 403, "only TWS's approvers approve for TWS");
    ok((await ap(a, AM, "XYZ")).status === 400, "approving says which company");
    r = await ap(a, AM, "PSG");
    ok(r.status === 200 && (await json(r)).approved === false, "PSG's approver approves; it waits for TWS");
    ok((await ap(m, AM, "PSG")).status === 409, "PSG can't approve twice");
    d = await view(a, AM);
    ok(d.approvals?.PSG?.byId === admin.id && d.approvals?.TWS === null && d.status === "draft", "the month shows who approved and who's still to");
    let todo = await json(await m("/api/approvals"));
    ok(todo.groups?.some(g => g.key === "intercompany" && g.items.some(i => i.href === `/intercompany?month=${AM}` && i.text.includes("TWS"))), "it's on the TWS approver's Approvals list");
    todo = await json(await a("/api/approvals"));
    ok(!todo.groups?.some(g => g.key === "intercompany" && g.items.some(i => i.href === `/intercompany?month=${AM}`)), "and off PSG's, now they've approved");
    // a change takes the approval off
    await send(fm, `/api/finance/intercompany/months/${AM}/lines`, "POST", { from: "TWS", name: "Paint", amount: 40, note: "Paint for PSG's set" });
    d = await view(a, AM);
    ok(d.approvals?.PSG === null && d.events?.some(e => e.text.startsWith("Approval by") && e.text.includes("taken off")), "a change after one approval takes it off, and says so");
    await ap(a, AM, "PSG");
    r = await ap(m, AM, "TWS");
    d = await view(a, AM);
    const days = Math.round((new Date(d.dueDate) - new Date(d.approvedAt)) / 86400e3);
    ok(r.status === 200 && d.status === "approved" && days === 21, "both approved: the month is approved, net due 21 days later");
    ok((await ap(m, AM, "TWS", "unapprove")).status === 409, "a locked month's approval can't be taken back");
    ok((await send(a, `/api/finance/intercompany/months/${AM}`, "POST", { action: "redraft" })).status === 409 && (await send(fm, `/api/finance/intercompany/months/${AM}/lines`, "POST", { from: "PSG", name: "X", amount: 1, note: "x" })).status === 409, "and nothing on it can change");
    ok(["Drafted", "Approved for PSG", "Approved for TWS", "Approved by both"].every(t => d.events.some(e => e.text.startsWith(t))), "every step is in the history");
    ok(d.parties?.PSG?.name && d.parties?.TWS?.name, "both companies' details come with it, for the statement");
    // one person per side; taking it back
    await send(a, "/api/finance/intercompany/months", "POST", { month: BM });
    ok((await ap(m, BM, "TWS")).status === 200, "the TWS approver approves the next month");
    ok((await ap(m, BM, "PSG")).status === 409, "but can't approve PSG's side as well");
    ok((await ap(a, BM, "TWS", "unapprove")).status === 403, "only the person who approved can take it back");
    r = await ap(m, BM, "TWS", "unapprove");
    d = await view(a, BM);
    ok(r.status === 200 && d.approvals.TWS === null, "they can take it back before the other side approves");

    // ── Stage 5: send to finance, invoiced, paid ─────────────────────────────
    const fin = (body) => send(a, `/api/finance/intercompany/months/${AM}`, "POST", body);
    ok((await fin({ action: "invoiced", psgSalesNo: "1" })).status === 409, "it can't be ticked invoiced before it's sent");
    ok((await send(f, `/api/intercompany/months/${AM}`, "POST", { action: "send" })).status === 403, "a freelancer can't send it");
    ok((await send(a, `/api/intercompany/months/${BM}`, "POST", { action: "send" })).status === 409, "a month both haven't approved can't be sent");
    await send(a, "/api/finance/intercompany/settings", "PUT", { financeUserId: null });
    ok((await send(m, `/api/intercompany/months/${AM}`, "POST", { action: "send" })).status === 400, "it says when no finance person is set");
    await send(a, "/api/finance/intercompany/settings", "PUT", { financeUserId: admin.id });
    r = await send(m, `/api/intercompany/months/${AM}`, "POST", { action: "send" });
    const sent = await json(r);
    made.tasks = [sent.taskId];
    const task = sent.taskId && await db.task.findUnique({ where: { id: sent.taskId } });
    ok(r.status === 200 && task?.assigneeUserId === admin.id && task.description.includes(`/intercompany?month=${AM}`) && task.description.includes("Net:") && task.description.includes("Paint"), "an approver sends it: a task for the finance person with the breakdown and a link to the month and statement");
    ok((await send(m, `/api/intercompany/months/${AM}`, "POST", { action: "send" })).status === 409, "it's only sent once");
    d = await view(a, AM);
    ok(d.status === "sent" && d.finance.sentBy && d.finance.taskId === sent.taskId, "the month shows it's with finance");
    ok((await send(m, `/api/finance/intercompany/months/${AM}`, "POST", { action: "invoiced", psgSalesNo: "1" })).status === 403, "only Finance ticks it invoiced");
    const both = d.totals.psg.count > 0 && d.totals.tws.count > 0;
    r = await fin({ action: "invoiced", psgSalesNo: "SI-101" });
    ok(r.status === 400 && (await json(r)).error.includes("TWS's purchase invoice"), "Invoiced needs every number the month needs");
    const nums = { psgSalesNo: "SI-101", twsPurchaseNo: "PI-55", twsSalesNo: "TSI-7", psgPurchaseNo: "PI-900", contraRef: "CONTRA-1" };
    r = await fin({ action: "invoiced", ...nums });
    d = await view(a, AM);
    ok(r.status === 200 && d.status === "invoiced" && d.finance.numbers.psgSalesNo === "SI-101" && (!both || d.finance.numbers.contraRef === "CONTRA-1"), "finance ticks invoiced with the invoice numbers");
    await fin({ action: "invoiced", ...nums, psgSalesNo: "SI-102" });
    d = await view(a, AM);
    ok(d.finance.numbers.psgSalesNo === "SI-102" && d.events.some(e => e.text.startsWith("Invoice numbers changed")), "a number can be corrected before it's paid, and that's in the history");
    // late
    ok(d.finance.late === false, "not late before the due date");
    await db.icMonth.update({ where: { month_partner: { month: AM, partner: "TWS" } }, data: { dueDate: new Date(Date.now() - 3 * 86400e3) } });
    d = await view(a, AM);
    ok(d.finance.late === true, "flagged late once the due date has passed unpaid");
    r = await fin({ action: "paid", note: "BACS 11/12" });
    d = await view(a, AM);
    ok(r.status === 200 && d.status === "paid" && d.finance.paidNote === "BACS 11/12" && d.finance.late === false, "finance ticks the net paid; it's no longer late");
    ok((await db.task.findUnique({ where: { id: sent.taskId } }))?.status === "done", "that closes the finance task");
    ok((await fin({ action: "paid" })).status === 409 && (await fin({ action: "invoiced", ...nums })).status === 409, "a paid month is finished");
    ok(["Drafted", "Approved for PSG", "Approved for TWS", "Approved by both", "Sent to finance", "Invoiced", "Net paid"].every(t => d.events.some(e => e.text.startsWith(t) || (t === "Net paid" && e.text.startsWith("Settled")))) && d.events.some(e => e.text.includes("(late)")), "every step from draft to paid is recorded");

    // ── Comments (17 Dec 2026, Rich) ─────────────────────────────────────────
    const COMMENT_URL = `/api/intercompany/months/${AM}`;
    ok((await send(m, COMMENT_URL, "POST", { action: "comment", text: "  " })).status === 400, "an empty comment isn't added");
    ok((await send(f, COMMENT_URL, "POST", { action: "comment", text: "Hello" })).status === 403, "a freelancer can't comment");
    const before = await db.notification.count({ where: { userId: admin.id } });
    r = await send(m, COMMENT_URL, "POST", { action: "comment", text: "Why is the paint on here twice?" });
    d = await view(a, AM);
    ok(r.status === 200 && d.events.some(e => e.comment && e.text === "Why is the paint on here twice?" && e.by), "an approver comments, even on a paid month, and it's in the history with their name");
    ok(d.status === "paid" && d.events.filter(e => e.comment).length === 1, "a comment changes nothing else");
    ok((await db.notification.count({ where: { userId: admin.id } })) > before, "the other approvers are told");

    // ── Stage 6: past months ─────────────────────────────────────────────────
    ok((await f("/api/intercompany/history")).status === 403, "a freelancer can't see past months");
    d = await json(await m("/api/intercompany/history"));
    const mine = (d.months ?? []).filter(x => made.more.includes(x.month));
    ok(mine.length === 2 && mine[0].month === BM && mine[1].month === AM, "an approver sees every month, newest first");
    const pastA = mine[1];
    ok(pastA?.status === "paid" && pastA.approvals.PSG?.by && pastA.approvals.TWS?.by && pastA.numbers.psgSalesNo === "SI-102" && pastA.paidAt && pastA.totals.psg.gross > 0, "a past month keeps its totals, status, approvals, invoice numbers and when it was paid");
    ok(mine[0].status === "draft" && mine[0].approvals.TWS === null, "and a month still in draft says so");
    d = await view(m, AM);
    ok(d.drafted && d.status === "paid" && d.approvals.PSG && d.approvals.TWS && d.lines.length > 0 && d.parties.PSG.name, "any past month opens with its lines and approvals, and what its statement needs");
  } finally {
    if (made.tasks?.length) await db.task.deleteMany({ where: { id: { in: made.tasks.filter(Boolean) } } });
    if (made.more) await db.icMonth.deleteMany({ where: { partner: "TWS", month: { in: made.more } } });
    if (made.ci?.length) await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    if (made.sup) await db.supplier.delete({ where: { id: made.sup } }).catch(() => {});
    if (made.brand) await db.marketingBrand.delete({ where: { id: made.brand } }).catch(() => {});
    if (made.ci?.length) await db.icMonth.deleteMany({ where: { partner: "TWS", month: (await import("../lib/intercompanyCore.ts")).ukMonth() } });
    if (made.month) await db.icMonth.deleteMany({ where: { partner: "TWS", month: made.month } });
    await db.icRule.deleteMany({ where: { id: { in: made.rules.filter(Boolean) } } });
    await db.icRuleChange.deleteMany({ where: { ruleId: null, byId: admin.id } });
    if (hadSettings) await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: hadSettings.psgEntityId, twsEntityId: hadSettings.twsEntityId, psgApprovers: hadSettings.psgApprovers, twsApprovers: hadSettings.twsApprovers, financeUserId: hadSettings.financeUserId, payByDays: hadSettings.payByDays, noCompanyIsPsg: hadSettings.noCompanyIsPsg } });
    else await db.icSettings.deleteMany({ where: { id: 1 } });
  }
});
