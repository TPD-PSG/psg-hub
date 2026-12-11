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
    await db.icMonth.deleteMany({ where: { month: TM } });
    r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "fixed", name: "IC test rent", amount: 1500, from: "PSG", salesNominal: "4900", purchaseNominal: "7100" });
    const rent = await json(r); made.rules.push(rent.id);
    r = await send(a, "/api/finance/intercompany/rules", "POST", { kind: "staff", name: "IC test workshop hand", amount: 2000, percent: 10, from: "TWS" });
    const hand = await json(r); made.rules.push(hand.id);
    d = await json(await a(`/api/finance/intercompany/months?month=${TM}`));
    ok(d.drafted === false, "a month not yet drafted says so");
    ok((await send(fm, "/api/finance/intercompany/months", "POST", { month: "2999-01" })).status === 400, "future months can't be drafted");
    ok((await send(vm, "/api/finance/intercompany/months", "POST", { month: TM })).status === 403, "view-only Finance can't draft");
    r = await send(a, "/api/finance/intercompany/months", "POST", { month: TM });
    ok(r.status === 201, "a month is drafted from the rules");
    ok((await send(a, "/api/finance/intercompany/months", "POST", { month: TM })).status === 200, "drafting it again changes nothing");
    d = await json(await a(`/api/finance/intercompany/months?month=${TM}`));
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
    d = await json(await a(`/api/finance/intercompany/months?month=${TM}`));
    ok(r.status === 200 && L("IC test rent")?.net === 1600 && L("Van hire")?.net === 80, "a redraft takes today's rules and keeps one-offs");
    ok((await a(`/api/finance/intercompany/lines/${L("IC test rent").id}`, { method: "DELETE" })).status === 400, "a rule's line can't be taken off on its own");
    ok((await a(`/api/finance/intercompany/lines/${one.id}`, { method: "DELETE" })).status === 200, "a one-off can");
    // locked once it isn't a draft
    await db.icMonth.update({ where: { month: TM }, data: { status: "approved" } });
    ok((await send(a, `/api/finance/intercompany/months/${TM}`, "POST", { action: "redraft" })).status === 409, "an approved month can't be redrafted");
    ok((await send(a, `/api/finance/intercompany/months/${TM}/lines`, "POST", { from: "PSG", name: "X", amount: 1, note: "x" })).status === 409, "or have lines added");
  } finally {
    if (made.month) await db.icMonth.deleteMany({ where: { month: made.month } });
    await db.icRule.deleteMany({ where: { id: { in: made.rules.filter(Boolean) } } });
    await db.icRuleChange.deleteMany({ where: { ruleId: null, byId: admin.id } });
    if (hadSettings) await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: hadSettings.psgEntityId, twsEntityId: hadSettings.twsEntityId, psgApprovers: hadSettings.psgApprovers, twsApprovers: hadSettings.twsApprovers, financeUserId: hadSettings.financeUserId, payByDays: hadSettings.payByDays, noCompanyIsPsg: hadSettings.noCompanyIsPsg } });
    else await db.icSettings.deleteMany({ where: { id: 1 } });
  }
});
