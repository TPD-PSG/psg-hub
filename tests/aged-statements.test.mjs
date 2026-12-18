import { run } from "./lib.mjs";

// Aged debtors and creditors, and client statements (6 Dec 2026): the age bands per client and
// supplier, the company filter, the spreadsheets, and both kinds of statement (what's owed, and
// everything in a period). No email is sent: locally the mail isn't set up, so sending fails safely.
export default () => run("aged-statements", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member] = users;
  const admin = users[3];
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body ?? {}) });
  const DAY = 86400e3;
  const ago = n => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - n * DAY);
  const ymd = d => d.toISOString().slice(0, 10);
  const made = { ci: [], client: [], supplier: [], entity: [] };
  try {
    // ── The plain rules ──────────────────────────────────────────────────────
    const A = await import("../lib/agedCore.ts");
    const it = (o) => ({ partyKey: "c:1", party: "X", partyId: 1, accountRef: null, email: null, id: Math.random(), reference: null, description: "d", issueDate: null, ...o });
    const today = new Date("2026-12-06T12:00:00Z");
    let p = A.agedByParty([
      it({ due: new Date("2026-12-10"), left: 100 }), it({ due: new Date("2026-11-20"), left: 50 }), it({ due: new Date("2026-08-01"), left: 25 }), it({ due: new Date("2026-11-01"), left: 0 }),
      it({ partyKey: "c:2", party: "Y", partyId: 2, due: new Date("2026-12-20"), left: 500 }),
    ], today);
    ok(p.length === 2 && p[0].party === "X" && p[0].bands.not_due === 100 && p[0].bands.d1_30 === 50 && p[0].bands.d90 === 25 && p[0].total === 175 && p[0].count === 3, "each client's money goes in its age band; paid ones are left out");
    ok(p[1].party === "Y", "whoever has most overdue comes first, even if someone else is owed more in all");
    ok(A.agedTotals(p).all === 675 && A.agedTotals(p).not_due === 600, "and the bands add up across everyone");
    ok(A.dueWithTerms({ issueDate: new Date("2026-11-01") }, 14).toISOString().slice(0, 10) === "2026-11-15" && A.dueWithTerms({ issueDate: new Date("2026-11-01") }, null).toISOString().slice(0, 10) === "2026-12-01", "a supplier invoice with no due date is due on their terms, or 30 days");
    const si = (o) => ({ kind: "invoice", reference: null, description: "Work", createdAt: new Date("2026-01-01"), dueDate: null, paidAmount: 0, payments: [], ...o });
    const invs = [
      si({ number: "101", issueDate: new Date("2026-08-10"), dueDate: new Date("2026-09-09"), gross: 120, paidAmount: 120, payments: [{ amount: 120, paidOn: new Date("2026-09-01"), method: "bank" }] }),
      si({ number: "102", issueDate: new Date("2026-10-05"), dueDate: new Date("2026-11-04"), gross: 240, paidAmount: 100, payments: [{ amount: 100, paidOn: new Date("2026-11-10"), method: "bank" }] }),
      { kind: "credit", number: "103", reference: null, description: "Credit", issueDate: new Date("2026-11-12"), createdAt: new Date("2026-11-12"), dueDate: null, gross: 40, paidAmount: 0, creditForNumber: "102", payments: [] },
      si({ number: "104", issueDate: new Date("2026-12-01"), dueDate: new Date("2026-12-31"), gross: 60 }),
      si({ number: null, issueDate: new Date("2026-12-02"), gross: 999 }),
    ];
    // 102: £240, £100 paid, the £40 credit makes paidAmount £140 once settled
    invs[1].paidAmount = 140;
    const o = A.openItems(invs, today);
    ok(o.lines.length === 2 && o.lines[0].number === "102" && o.lines[0].left === 100 && o.lines[1].left === 60 && o.total === 160, "what's owed lists only unpaid invoices, with what's left on each");
    ok(o.bands.d31_60 === 100 && o.bands.not_due === 60, "aged by their due dates");
    const act = A.activity(invs, new Date("2026-10-01"), new Date("2026-11-30"));
    ok(act.opening === 0 && act.lines.map(l => `${l.type}:${l.number}`).join(",") === "invoice:102,payment:102,credit:103", "a period statement lists invoices, payments and credits in date order, no drafts");
    ok(act.lines.at(-1).balance === 100 && act.closing === 100 && act.debits === 240 && act.credits === 140, "with a running balance");
    const act2 = A.activity(invs, new Date("2026-11-11"), new Date("2026-12-06"));
    ok(act2.opening === 140 && act2.closing === 160 && act2.lines.length === 2, "the balance brought forward is everything before the start");
    const em = A.statementEmail({ client: "X", company: "PSG", signOff: "Toby", mode: "open", total: 160, overdue: 100 });
    ok(em.subject === "Statement of account from PSG" && em.body.includes("£160.00") && em.body.includes("£100.00 is now overdue") && !/Kind regards/.test(em.body), "the email says the balance and what's overdue (no sign-off: the Finance signature is added as it's sent)");
    ok(A.statementEmail({ client: "X", company: "PSG", signOff: "T", mode: "open", total: -5, overdue: 0 }).body.includes("£5.00 in credit"), "or that they're in credit");

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await f("/api/finance/aged?side=debtors")).status === 403 && (await m("/api/finance/aged?side=creditors")).status === 403, "only Finance sees aged debtors and creditors");
    ok((await m("/api/finance/aged/export?side=debtors")).status === 403 && (await m("/api/finance/statements/1?mode=open")).status === 403, "or downloads them, or sees a statement");

    // ── Set up ───────────────────────────────────────────────────────────────
    const tag = Date.now().toString(36);
    const ent = await db.entity.create({ data: { name: "AS test company", slug: `as-test-${tag}` } });
    made.entity.push(ent.id);
    const c1 = await db.client.create({ data: { name: "AS Test Client", type: "other", accountRef: "ASTEST1", billingEmail: "accounts@as-client.example.test", billingAddress: "1 Test Road\nTestville" } });
    made.client.push(c1.id);
    const sup = await db.supplier.create({ data: { name: "AS Test Supplier", paymentTermsDays: 14, accountRef: "ASSUP1" } });
    made.supplier.push(sup.id);
    const mk = (over) => db.companyInvoice.create({ data: { description: "AS test", status: "sent", ...over } });
    const x1 = await mk({ type: "sales", kind: "invoice", party: c1.name, clientId: c1.id, number: `AS${tag}1`, netAmount: 100, vatAmount: 20, issueDate: ago(75), dueDate: ago(45) });
    const x2 = await mk({ type: "sales", kind: "invoice", party: c1.name, clientId: c1.id, number: `AS${tag}2`, netAmount: 200, vatAmount: 40, issueDate: ago(5), dueDate: ago(-25), paidAmount: 40, entityId: ent.id });
    await db.invoicePayment.create({ data: { invoiceId: x2.id, amount: 40, paidOn: ago(2), method: "bank" } });
    const x3 = await mk({ type: "sales", kind: "invoice", party: c1.name, clientId: c1.id, netAmount: 9, vatAmount: 0, status: "draft" });
    const x4 = await mk({ type: "sales", kind: "invoice", party: "AS Test Unlinked Ltd", number: `AS${tag}4`, netAmount: 10, vatAmount: 2, issueDate: ago(100), dueDate: ago(95) });
    const y1 = await mk({ type: "purchase", kind: "invoice", party: sup.name, supplierId: sup.id, reference: "ASP-1", netAmount: 50, vatAmount: 10, issueDate: ago(20), status: "received", approval: "approved" });
    const y2 = await mk({ type: "purchase", kind: "invoice", party: sup.name, supplierId: sup.id, reference: "ASP-2", netAmount: 70, vatAmount: 0, issueDate: ago(20), status: "paid", paidAmount: 70 });
    made.ci.push(x1.id, x2.id, x3.id, x4.id, y1.id, y2.id);

    // ── Aged debtors ─────────────────────────────────────────────────────────
    let d = await json(await a("/api/finance/aged?side=debtors"));
    const me = d.parties?.find(x => x.key === `c:${c1.id}`);
    ok(me?.total === 320 && me.bands.d31_60 === 120 && me.bands.not_due === 200 && me.accountRef === "ASTEST1" && me.count === 2, "a client's line: £120 over 31–60 days, £200 not due (after their £40), the draft left out");
    const un = d.parties?.find(x => x.party === "AS Test Unlinked Ltd");
    ok(un && un.partyId === null && un.bands.d90 === 12, "a name not linked to a client still shows, aged");
    ok(d.items.filter(i => i.partyKey === `c:${c1.id}`).length === 2 && d.items.find(i => i.id === x1.id)?.daysOver === 45, "the invoices behind each line come with it");
    d = await json(await a(`/api/finance/aged?side=debtors&entity=${ent.id}`));
    ok(d.parties.length === 1 && d.parties[0].total === 200, "one company's view shows only its invoices");

    // ── Aged creditors ───────────────────────────────────────────────────────
    d = await json(await a("/api/finance/aged?side=creditors"));
    const s = d.parties?.find(x => x.key === `s:${sup.id}`);
    ok(s?.total === 60 && s.bands.d1_30 === 60 && s.count === 1, "a supplier's line: due on their 14-day terms, so 6 days over; paid ones left out");

    // ── Spreadsheets ─────────────────────────────────────────────────────────
    let r = await a("/api/finance/aged/export?side=debtors");
    let rows = (await r.text()).replace(/^﻿/, "").trim().split("\r\n");
    ok(r.status === 200 && /Aged debtors/.test(r.headers.get("content-disposition") ?? "") && rows[0] === "Account ref,Name,Not due yet,1–30 days over,31–60 days over,61–90 days over,Over 90 days,Total", "aged debtors download with Sage-style bands");
    ok(rows.some(x => x === "ASTEST1,AS Test Client,200,0,120,0,0,320") && rows.at(-1).startsWith(",Total,"), "one line per client, and a total line");
    r = await a("/api/finance/aged/export?side=creditors&detail=1");
    rows = (await r.text()).replace(/^﻿/, "").trim().split("\r\n");
    ok(rows[0].startsWith("Account ref,Name,Their invoice no,") && rows.some(x => x.startsWith("ASSUP1,AS Test Supplier,ASP-1,AS test,") && x.endsWith(",6,1–30 days over,60")), "or one line per invoice");

    // ── Statements ───────────────────────────────────────────────────────────
    ok((await a("/api/finance/statements/999999999?mode=open")).status === 404, "no statement for a client that isn't there");
    d = await json(await a(`/api/finance/statements/${c1.id}?mode=open`));
    ok(d.client?.name === "AS Test Client" && d.client.accountRef === "ASTEST1" && d.open.lines.length === 2 && d.open.total === 320 && d.open.overdue === 120, "what's owed: both unpaid invoices, £320, £120 overdue");
    ok(d.open.lines[1].paid === 40 && d.open.lines[1].left === 200, "a part-paid one shows what's been paid and what's left");
    ok(d.email.to === "accounts@as-client.example.test" && d.email.subject.startsWith("Statement of account from") && d.email.body.includes("£320.00"), "the email is drafted to their billing address for Finance to check");
    ok(d.activity === null, "and no period part when it's just what's owed");
    d = await json(await a(`/api/finance/statements/${c1.id}?mode=activity&start=${ymd(ago(10))}&end=${ymd(ago(0))}`));
    ok(d.activity?.opening === 120 && d.activity.lines.map(l => l.type).join(",") === "invoice,payment" && d.activity.closing === 320, "everything in a period: £120 brought forward, the new invoice and the payment, £320 at the end");
    ok((await a(`/api/finance/statements/${c1.id}?mode=activity&start=2026-12-10&end=2026-12-01`)).status === 400, "the start has to be before the end");
    ok((await a(`/api/finance/statements/${c1.id}?mode=activity&start=2020-01-01&end=2026-12-01`)).status === 400, "and a statement covers three years at most");

    // ── Sending (no email goes locally) ──────────────────────────────────────
    const pdf = Buffer.from("%PDF-1.4\n" + "x".repeat(200)).toString("base64");
    ok((await send(m, `/api/finance/statements/${c1.id}`, "POST", { mode: "open", to: "a@example.test", subject: "s", body: "b", pdf })).status === 403, "only Finance can send a statement");
    ok((await send(a, `/api/finance/statements/${c1.id}`, "POST", { mode: "open", to: "not an email", subject: "s", body: "b", pdf })).status === 400, "it needs a real email address");
    ok((await send(a, `/api/finance/statements/${c1.id}`, "POST", { mode: "open", to: "a@example.test", subject: "s", body: "b", pdf: "nope" })).status === 400, "and the PDF");
    r = await send(a, `/api/finance/statements/${c1.id}`, "POST", { mode: "open", to: "a@example.test", subject: "s", body: "b", pdf });
    ok(r.status === 502 && !(await db.statementSent.findFirst({ where: { clientId: c1.id } })), "if the email doesn't go, nothing is logged as sent");
    await db.statementSent.create({ data: { clientId: c1.id, mode: "open", balance: 320, sentTo: "accounts@as-client.example.test", byId: admin.id } });
    d = await json(await a("/api/finance/aged?side=debtors"));
    ok(!!d.lastStatement?.[c1.id]?.at, "once one's sent, the list shows when");
    d = await json(await a(`/api/finance/statements/${c1.id}?mode=open`));
    ok(d.lastSent?.to === "accounts@as-client.example.test", "and so does the statement");
  } finally {
    if (made.client.length) await db.statementSent.deleteMany({ where: { clientId: { in: made.client } } });
    if (made.ci.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }); }
    if (made.client.length) await db.client.deleteMany({ where: { id: { in: made.client } } });
    if (made.supplier.length) await db.supplier.deleteMany({ where: { id: { in: made.supplier } } });
    if (made.entity.length) await db.entity.deleteMany({ where: { id: { in: made.entity } } });
  }
});
