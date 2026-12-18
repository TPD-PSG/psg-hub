import { run } from "./lib.mjs";

// Cash flow and money owed (5 Dec 2026): unpaid sales invoices and PM fees aged and chased (reminders are
// drafted to check, never sent here), and a forecast from typed-in bank balances by week or month.
export default () => run("cash-flow", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { entity: null, entity2: null, prod: null, inv: [] };
  const DAY = 86400e3;
  const ymd = t => new Date(t).toISOString().slice(0, 10);
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const O = await import("../lib/moneyOwed.ts");
    const today = new Date("2026-12-05T10:00:00Z");
    ok(O.dueOf({ dueDate: new Date("2026-11-01") }).toISOString().startsWith("2026-11-01") && O.dueOf({ issueDate: new Date("2026-11-01") }).toISOString().startsWith("2026-12-01"), "due on its due date, else 30 days after it was issued");
    ok(O.daysOver(new Date("2026-12-01"), today) === 4 && O.daysOver(new Date("2026-12-10"), today) === -5, "days over counts whole days");
    ok(O.bucketOf(0) === "not_due" && O.bucketOf(1) === "d1_30" && O.bucketOf(31) === "d31_60" && O.bucketOf(61) === "d61_90" && O.bucketOf(91) === "d90", "aged into not due, 1–30, 31–60, 61–90 and over 90");
    const tot = O.bucketTotals([{ bucket: "d1_30", gross: 100.1 }, { bucket: "d1_30", gross: 0.2 }, { bucket: "d90", gross: 50 }]);
    ok(tot.d1_30 === 100.3 && tot.d90 === 50 && tot.all === 150.3 && tot.not_due === 0, "totals per age and overall");
    ok(O.parseOwedKey("inv:12")?.id === 12 && O.parseOwedKey("fee:3")?.kind === "fee" && O.parseOwedKey("po:1") === null && O.parseOwedKey(5) === null, "only invoices and fee stages can be chased");
    const base = { party: "Acme Productions", reference: "INV-42", description: "Lighting hire", gross: 1200, due: new Date("2026-11-20"), company: "PSG", signOff: "Sam" };
    const d0 = O.reminderDraft({ ...base, daysOver: 15, emailsSent: 0 });
    ok(d0.subject.startsWith("Reminder: invoice INV-42") && d0.body.includes("£1,200.00") && d0.body.includes("20 November 2026") && !/Kind regards/.test(d0.body), "a first reminder is friendly, with the amount and due date (the Finance signature says who it's from)");
    ok(O.reminderDraft({ ...base, daysOver: 15, emailsSent: 1 }).subject.startsWith("Second reminder"), "the second is firmer");
    const d2 = O.reminderDraft({ ...base, daysOver: 75, emailsSent: 0 });
    ok(d2.subject.startsWith("Overdue:") && d2.body.includes("75 days overdue"), "a long-overdue one says how overdue");
    ok(O.reminderDraft({ ...base, reference: null, daysOver: -3, emailsSent: 0 }).body.includes("our invoice for Lighting hire"), "with no number, it says what the invoice was for");
    ok(O.textToHtml("a <b> & c\nd\n\ne") === "<p>a &lt;b&gt; &amp; c<br>d</p><p>e</p>", "the email body is escaped and keeps its paragraphs");

    const C = await import("../lib/cashFlow.ts");
    const wk = C.periods("week", today);
    ok(wk.length === 13 && wk[0].start === "2026-11-30" && wk[0].end === "2026-12-06" && wk[1].start === "2026-12-07" && wk[0].label === "w/c 30 Nov", "13 weeks from this week's Monday");
    const mo = C.periods("month", today);
    ok(mo.length === 12 && mo[0].start === "2026-12-01" && mo[0].end === "2026-12-31" && mo[1].end === "2027-01-31" && mo[2].end === "2027-02-28", "12 months from the 1st of this one");
    ok(C.occurrences({ every: "week", startDate: "2026-11-02" }, "2026-12-01", "2026-12-20").join() === "2026-12-07,2026-12-14", "weekly items keep their weekday");
    ok(C.occurrences({ every: "month", startDate: "2026-10-31" }, "2026-11-01", "2027-01-31").join() === "2026-11-30,2026-12-31,2027-01-31", "monthly on the 31st falls on each month's last day");
    ok(C.occurrences({ every: "quarter", startDate: "2026-01-15" }, "2026-01-01", "2026-12-31").length === 4, "quarterly is four a year");
    ok(C.occurrences({ every: "month", startDate: "2026-12-25", endDate: "2027-02-01" }, "2026-12-01", "2027-06-30").length === 2, "an end date stops it");
    ok(C.occurrences({ every: "once", startDate: "2026-12-10" }, "2026-12-01", "2026-12-31").join() === "2026-12-10" && !C.occurrences({ every: "once", startDate: "2027-12-10" }, "2026-12-01", "2026-12-31").length, "a one-off only once, if it's in range");
    const lines = [
      { date: "2026-11-01", amount: 500, dir: "in", group: "Sales invoices", label: "late", entityId: 1 },
      { date: "2026-12-08", amount: 200, dir: "out", group: "Purchase invoices", label: "bill", entityId: 1 },
      { date: "2026-12-09", amount: 50, dir: "out", group: "Regular money out", label: "rent", entityId: 1 },
    ];
    const fc = C.forecast(wk, lines, 1000);
    ok(fc.periods[0].totalIn === 500 && fc.periods[0].closing === 1500, "anything late and unpaid counts in the first week");
    ok(fc.periods[1].totalOut === 250 && fc.periods[1].out["Purchase invoices"] === 200 && fc.periods[1].net === -250 && fc.periods[1].closing === 1250, "money out by kind, net and the balance after");
    ok(fc.lowest.closing === 1250 && C.forecast(wk, lines, null).periods[0].closing === null, "the lowest point is found; no balance, no running total");
    const ents = [{ id: 1, name: "Production Solutions Group", shortName: "PSG", bankWithId: null }, { id: 2, name: "Rental/Crew", shortName: null, bankWithId: 1 }, { id: 3, name: "PSG Apps", shortName: null, bankWithId: 1 }, { id: 4, name: "TWS", shortName: "TWS", bankWithId: null }, { id: 5, name: "Odd", shortName: null, bankWithId: 99 }];
    ok(C.bankOf(ents, 2) === 1 && C.bankOf(ents, 1) === 1 && C.bankOf(ents, 4) === 4 && C.bankOf(ents, 5) === 5, "a company uses its own bank account, or the one it shares (a gone one counts as its own)");
    const bk = C.bankAccounts(ents);
    ok(bk.length === 3 && bk[0].label === "PSG + Rental/Crew + PSG Apps" && bk[0].memberIds.join() === "1,2,3" && bk[1].label === "TWS", "PSG, Rental/Crew and PSG Apps are one bank account");
    ok(C.expectedOn(new Date("2026-12-20"), new Date("2026-11-01")) === "2026-12-20" && C.expectedOn(null, new Date("2026-11-01"), 14) === "2026-11-15" && C.expectedOn(null, null) === null, "expected on its due date, else some days after");

    // ── Access ───────────────────────────────────────────────────────────────
    for (const url of ["/api/finance/money-owed", "/api/finance/cash-flow"]) {
      ok((await f(url)).status === 403 && (await m(url)).status === 403, `${url}: freelancers and staff without Finance can't see it`);
    }

    // ── Money owed ───────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "CF Test Co", shortName: "CFT" } });
    made.entity2 = await db.entity.create({ data: { name: "CF Other Co" } });
    let r = await send(a, "/api/invoices", "POST", { type: "sales", party: "CF Test Client", reference: "CF-1", description: "Lighting", netAmount: 1000, vatAmount: 200, issueDate: ymd(Date.now() - 50 * DAY), dueDate: ymd(Date.now() - 20 * DAY), status: "sent", entityId: made.entity.id });
    let d = await json(r);
    made.inv.push(d.id);
    ok(r.status === 200 && d.entityId === made.entity.id, "a sales invoice can be given its company");
    const draft = await db.companyInvoice.create({ data: { type: "sales", party: "CF Draft Client", description: "Not sent", netAmount: 99, status: "draft", entityId: made.entity.id } });
    made.inv.push(draft.id);
    const bill = await db.companyInvoice.create({ data: { type: "purchase", party: "CF Supplier", description: "Paint", netAmount: 100, vatAmount: 20, dueDate: new Date(Date.now() + 9 * DAY), status: "received", entityId: made.entity.id } });
    made.inv.push(bill.id);
    made.prod = await db.production.create({ data: { name: "CF test show", type: "play", status: "planning", entityId: made.entity.id } });
    const fee = await db.feeStage.create({ data: { productionId: made.prod.id, label: "Deposit", amount: 3000, invoicedAt: new Date(Date.now() - 5 * DAY), dueDate: new Date(Date.now() + 10 * DAY) } });
    await db.feeStage.create({ data: { productionId: made.prod.id, label: "Opening", amount: 4000, dueDate: new Date(Date.now() + 40 * DAY), sortOrder: 1 } });

    d = await json(await a(`/api/finance/money-owed?entity=${made.entity.id}`));
    const inv = d.rows?.find(x => x.key === `inv:${made.inv[0]}`), fr = d.rows?.find(x => x.key === `fee:${fee.id}`);
    ok(inv?.gross === 1200 && inv.bucket === "d1_30" && inv.daysOver === 20 && inv.entity?.id === made.entity.id, "a sent invoice 20 days late is owed, aged 1–30 days");
    ok(fr?.gross === 3000 && fr.bucket === "not_due" && fr.description === "PM fee: Deposit", "an invoiced PM fee stage is owed, not due yet");
    ok(!d.rows.some(x => x.key === `inv:${draft.id}`) && !d.rows.some(x => x.key === `inv:${bill.id}`) && !d.rows.some(x => x.description === "PM fee: Opening"), "drafts, purchase invoices and fees not yet invoiced aren't owed");
    ok(d.totals?.all === 4200 && d.totals.d1_30 === 1200, "the totals add up");
    d = await json(await a(`/api/finance/money-owed?entity=${made.entity2.id}`));
    ok(!d.rows.some(x => x.key === `inv:${made.inv[0]}`), "another company's list doesn't show it");

    ok((await send(a, "/api/finance/money-owed/chase", "POST", { key: `inv:${made.inv[0]}`, text: " " })).status === 400, "a chase note needs words");
    ok((await send(a, "/api/finance/money-owed/chase", "POST", { key: `inv:${bill.id}`, text: "x" })).status === 404, "purchase invoices can't be chased");
    r = await send(a, "/api/finance/money-owed/chase", "POST", { key: `inv:${made.inv[0]}`, text: "Rang them, paying Friday" });
    ok(r.status === 201, "a call can be noted");
    d = await json(await a(`/api/finance/money-owed?entity=${made.entity.id}`));
    ok(d.rows.find(x => x.key === `inv:${made.inv[0]}`)?.lastChase?.text === "Rang them, paying Friday", "the last chase shows on the list");
    d = await json(await a(`/api/finance/money-owed/reminder?key=inv:${made.inv[0]}`));
    ok(d.subject?.includes("CF-1") && d.body?.includes("£1,200.00") && (d.subject.includes("CF Test Co") || d.body.includes("CF Test Co")), "a reminder is drafted with the invoice, amount and company");
    ok((await send(a, "/api/finance/money-owed/reminder", "POST", { key: `inv:${made.inv[0]}`, to: "not an email", subject: "s", body: "b" })).status === 400, "a reminder needs a real address before it's sent");
    ok((await send(a, "/api/finance/money-owed/paid", "POST", { key: `fee:${fee.id}`, date: ymd(Date.now() + 5 * DAY) })).status === 400, "it can't be paid in the future");
    r = await send(a, "/api/finance/money-owed/paid", "POST", { key: `inv:${made.inv[0]}` });
    const paid = await db.companyInvoice.findUnique({ where: { id: made.inv[0] } });
    ok(r.status === 200 && paid.status === "paid" && paid.paidAt, "marking it paid records when");
    ok((await send(a, "/api/finance/money-owed/paid", "POST", { key: `inv:${made.inv[0]}` })).status === 409, "it can't be paid twice");
    d = await json(await a(`/api/finance/money-owed?entity=${made.entity.id}`));
    ok(!d.rows.some(x => x.key === `inv:${made.inv[0]}`), "once paid it leaves the list");

    // ── Cash flow ────────────────────────────────────────────────────────────
    ok((await send(a, "/api/finance/cash-flow/balance", "POST", { entityId: made.entity.id, amount: "lots" })).status === 400, "a balance has to be an amount");
    ok((await send(a, "/api/finance/cash-flow/balance", "POST", { entityId: made.entity.id, amount: 10, asOf: ymd(Date.now() + 3 * DAY) })).status === 400, "a balance can't be for the future");
    ok((await send(a, "/api/finance/cash-flow/balance", "POST", { entityId: made.entity.id, amount: "5,000", asOf: ymd(Date.now() - 2 * DAY) })).status === 201, "a company's balance can be typed in");
    ok((await send(a, "/api/finance/cash-flow/balance", "POST", { entityId: made.entity.id, amount: "-1,500.50" })).status === 201, "a newer one (overdrawn) replaces it");
    ok((await send(a, "/api/finance/cash-flow/items", "POST", { entityId: made.entity.id, label: "", direction: "out", amount: 10, every: "month", startDate: ymd(Date.now()) })).status === 400, "a regular item needs a name");
    ok((await send(a, "/api/finance/cash-flow/items", "POST", { entityId: made.entity.id, label: "Rent", direction: "out", amount: 10, every: "fortnight", startDate: ymd(Date.now()) })).status === 400, "and a known frequency");
    r = await send(a, "/api/finance/cash-flow/items", "POST", { entityId: made.entity.id, label: "CF Wages", direction: "out", amount: 2000, every: "week", startDate: ymd(Date.now() + DAY) });
    const item = (await json(r)).item;
    ok(r.status === 201 && item?.every === "week", "regular money out can be added");

    d = await json(await a(`/api/finance/cash-flow?entity=${made.entity.id}`));
    ok(d.view === "week" && d.periods?.length === 13 && d.opening === -1500.5, "13 weeks, starting from the latest balance");
    const sumOut = g => d.periods.reduce((s, p) => s + (p.out[g] ?? 0), 0), sumIn = g => d.periods.reduce((s, p) => s + (p.in[g] ?? 0), 0);
    ok(sumIn("PM fees") === 7000 && sumOut("Purchase invoices") === 120, "PM fee stages (invoiced or not) and unpaid bills are in it");
    ok(sumOut("Regular money out") >= 2000 * 12 && d.items.some(i => i.label === "CF Wages"), "the wages come off every week");
    ok(!d.lines.some(l => l.label.includes("CF Draft Client")) && !d.lines.some(l => l.label.includes("CF-1")), "drafts and paid invoices aren't counted");
    const last = d.periods[d.periods.length - 1];
    const expected = Math.round((-1500.5 + d.periods.reduce((s, p) => s + p.net, 0)) * 100) / 100;
    ok(Math.abs(last.closing - expected) < 0.01 && d.lowest?.closing <= -1500.5, "the balance runs on week to week, and the low point is shown");
    d = await json(await a(`/api/finance/cash-flow?view=month&entity=${made.entity.id}`));
    ok(d.view === "month" && d.periods.length === 12, "or 12 months");
    d = await json(await a(`/api/finance/cash-flow?entity=${made.entity2.id}`));
    ok(d.opening === null && d.missing.includes("CF Other Co") && !d.lines.some(l => l.label.includes("CF Supplier")), "another company has its own (here none yet)");
    // ── Shared bank account ──────────────────────────────────────────────────
    const share = body => send(a, "/api/finance/cash-flow/banks", "PATCH", body);
    ok((await send(m, "/api/finance/cash-flow/banks", "PATCH", { entityId: made.entity2.id, bankWithId: made.entity.id })).status === 403, "only Finance says who shares a bank account");
    ok((await share({ entityId: made.entity2.id, bankWithId: made.entity2.id })).status === 400, "a company can't share its own account");
    ok((await share({ entityId: made.entity2.id, bankWithId: made.entity.id })).status === 200, "a company can use another's bank account");
    ok((await share({ entityId: made.entity.id, bankWithId: made.entity2.id })).status === 400, "…and the account holder can't then point at a sharer");
    d = await json(await a(`/api/finance/cash-flow?entity=${made.entity2.id}`));
    ok(d.opening === -1500.5 && !d.missing.length && d.bank === made.entity.id && d.banks.find(b => b.id === made.entity.id)?.memberIds.includes(made.entity2.id), "picking the sharer shows the whole account, with the holder's balance");
    ok(d.lines.some(l => l.label.includes("CF Supplier")) && d.items.some(i => i.label === "CF Wages"), "…and both companies' money in and out");
    ok((await send(a, "/api/finance/cash-flow/balance", "POST", { entityId: made.entity2.id, amount: "9,000" })).status === 201, "a balance typed for a sharer…");
    ok((await db.bankBalance.findFirst({ where: { entityId: made.entity.id }, orderBy: { id: "desc" } }))?.amount === 9000, "…is kept against the account holder");
    d = await json(await a(`/api/finance/cash-flow?entity=${made.entity.id}`));
    ok(d.opening === 9000, "one balance for the shared account");
    d = await json(await a(`/api/finance/cash-flow?company=${made.entity2.id}`));
    ok(d.company === made.entity2.id && d.opening === null && !d.balances.length && !d.lines.some(l => l.label.includes("CF Supplier")) && !d.items.some(i => i.label === "CF Wages"), "one company in a shared account: only its own money in and out, no balance");
    d = await json(await a(`/api/finance/cash-flow?company=${made.entity.id}`));
    ok(d.company === made.entity.id && d.lines.some(l => l.label.includes("CF Supplier")) && d.items.some(i => i.label === "CF Wages") && d.opening === null, "…and the holder's own, kept apart too");
    ok((await share({ entityId: made.entity2.id, bankWithId: null })).status === 200, "a sharer can go back to its own account");
    d = await json(await a(`/api/finance/cash-flow?entity=${made.entity2.id}`));
    ok(d.opening === null && !d.lines.some(l => l.label.includes("CF Wages")), "…and is on its own again");
    // Repeating invoices (13 Dec 2026): each draft still to come is projected, and a made draft counts too
    made.client = await db.client.create({ data: { name: "ZZ Example Repeat Client", type: "other", paymentTermsDays: 14 } });
    made.rep = await db.recurringInvoice.create({ data: { clientId: made.client.id, entityId: made.entity.id, description: "ZZ storage", lines: JSON.stringify([{ description: "Storage", quantity: 1, unitPrice: 500, vatRate: 20 }]), every: "month", nextDate: new Date(Date.now() + 3 * DAY) } });
    const repDraft = await db.companyInvoice.create({ data: { type: "sales", party: "ZZ Example Repeat Client", description: "ZZ storage", netAmount: 500, vatAmount: 100, status: "draft", recurringId: made.rep.id, issueDate: new Date(), dueDate: new Date(Date.now() + 14 * DAY), entityId: made.entity.id } });
    made.inv.push(repDraft.id);
    d = await json(await a(`/api/finance/cash-flow?view=month&entity=${made.entity.id}`));
    const reps = d.lines.filter(l => l.group === "Repeating invoices" && l.label.includes("ZZ storage"));
    ok(reps.length >= 2 && reps.every(l => l.amount === 600) && reps[0].date === ymd(Date.now() + 17 * DAY), "a monthly repeating invoice is projected each month, inc VAT, due on the client's terms");
    ok(d.lines.some(l => l.group === "Sales invoices" && l.amount === 600 && l.label.includes("ZZ Example Repeat Client")) && !d.lines.some(l => l.label.includes("CF Draft Client")), "its draft waiting to be sent counts; other drafts don't");
    await db.recurringInvoice.update({ where: { id: made.rep.id }, data: { active: false } });
    d = await json(await a(`/api/finance/cash-flow?view=month&entity=${made.entity.id}`));
    ok(!d.lines.some(l => l.group === "Repeating invoices" && l.label.includes("ZZ storage")), "a paused one isn't projected");

    ok((await a(`/api/finance/cash-flow/items/${item.id}`, { method: "DELETE" })).status === 200, "a regular item can be removed");
    d = await json(await a(`/api/finance/cash-flow?entity=${made.entity.id}`));
    ok(!d.lines.some(l => l.label === "CF Wages"), "and it's off the forecast");
  } finally {
    if (made.inv.length) await db.companyInvoice.updateMany({ where: { id: { in: made.inv } }, data: { recurringId: null } });
    if (made.rep) await db.recurringInvoice.delete({ where: { id: made.rep.id } });
    if (made.client) await db.client.delete({ where: { id: made.client.id } });
    if (made.inv.length) {
      await db.moneyChase.deleteMany({ where: { key: { in: made.inv.map(i => `inv:${i}`) } } });
      await db.companyInvoice.deleteMany({ where: { id: { in: made.inv } } });
    }
    if (made.prod) {
      const fs = await db.feeStage.findMany({ where: { productionId: made.prod.id }, select: { id: true } });
      await db.moneyChase.deleteMany({ where: { key: { in: fs.map(x => `fee:${x.id}`) } } });
      await db.feeStage.deleteMany({ where: { productionId: made.prod.id } });
      await db.production.delete({ where: { id: made.prod.id } });
    }
    for (const e of [made.entity, made.entity2]) if (e) {
      await db.cashFlowItem.deleteMany({ where: { entityId: e.id } });
      await db.bankBalance.deleteMany({ where: { entityId: e.id } });
      await db.entity.delete({ where: { id: e.id } });
    }
  }
});
