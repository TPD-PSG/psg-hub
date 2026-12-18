import { run } from "./lib.mjs";

// Weekly payment runs (18 Dec 2026, Toby: a run for PSG and TWS every Friday, made by the Hub; "if an invoice is
// in by lunchtime on a Wednesday it'll be paid the following Friday"; "then we approve a payment run").
export default () => run("weekly-payment-runs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const R = await import("../lib/paymentRunCore.ts");
  const H = new Set(["2026-12-25", "2026-12-28", "2027-01-01"]);
  // ── The rules ─────────────────────────────────────────────────────────────
  ok(R.cutoffFor("2026-12-25").toISOString() === "2026-12-16T12:00:00.000Z" && R.cutoffFor("2027-07-09").toISOString() === "2027-06-30T11:00:00.000Z", "a Friday's cut-off is 12:00 London on the Wednesday the week before, summer time included");
  ok(R.askFor("2026-12-25").toISOString() === "2026-12-23T12:00:00.000Z" && R.askFromCutoff(R.cutoffFor("2026-12-25")).getTime() === R.askFor("2026-12-25").getTime(), "approval is asked for on the Wednesday of the pay week, at 12:00");
  ok(R.runFridayFor(new Date("2026-12-13T10:00:00Z")) === "2026-12-25" && R.runFridayFor(new Date("2026-12-16T11:59:00Z")) === "2026-12-25" && R.runFridayFor(new Date("2026-12-16T12:01:00Z")) === "2027-01-01" && R.runFridayFor(new Date("2026-12-09T11:00:00Z")) === "2026-12-18", "in by Wednesday lunchtime: paid the following week's Friday (an invoice from Sat 13 Dec is paid 25 Dec, not 18 Dec)");
  ok(R.payDayFor("2026-12-25", H) === "2026-12-24" && R.payDayFor("2027-01-01", H) === "2026-12-31" && R.payDayFor("2026-12-18", H) === "2026-12-18", "a bank holiday Friday pays the working day before (24 and 31 December this year)");
  ok(R.weeklyFridays(new Date("2026-12-18T13:00:00Z"), H).join() === "2026-12-18,2026-12-25,2027-01-01" && R.weeklyFridays(new Date("2026-12-19T09:00:00Z"), H).join() === "2026-12-25,2027-01-01,2027-01-08", "there's this Friday's run (until it's passed) and the next two");

  // ── The runs themselves ──────────────────────────────────────────────────
  const admin = users[3];
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const send = (url, method, body) => a(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const before = await db.setting.findUnique({ where: { key: "payment_runs_weekly" } });
  const made = { ents: [], ci: [] };
  try {
    const E = await db.entity.create({ data: { name: "ZZ Weekly PSG", slug: "zz-weekly-psg" } }); made.ents.push(E.id);
    const shared = await db.entity.create({ data: { name: "ZZ Weekly Rentals", slug: "zz-weekly-rentals", bankWithId: E.id } }); made.ents.push(shared.id);
    let list = await json(await a("/api/finance/payment-runs"));
    ok(!list.some?.(r => r.standing && r.entity === E.name), "a new company's account isn't given weekly runs until it's ticked");
    const ticks = await json(await a("/api/finance/payment-runs/weekly"));
    const mine = ticks.find?.(t => t.id === E.id);
    ok(mine && mine.weekly === false && mine.companies.includes("ZZ Weekly Rentals"), "the weekly ticks list each bank account with the companies on it");
    const keep = ticks.filter(t => t.weekly).map(t => t.id);
    ok((await send("/api/finance/payment-runs/weekly", "PUT", { ids: [...keep, E.id] })).status === 200, "Finance ticks an account for weekly runs");

    const now = new Date();
    const [, f0, f1] = R.weeklyFridays(now, new Set());
    const c0 = R.cutoffFor(f0), c1 = R.cutoffFor(f1);
    const inv = (over) => db.companyInvoice.create({ data: { type: "purchase", kind: "invoice", description: "ZZ weekly", status: "received", approval: "approved", entityId: E.id, party: "ZZ Weekly Timber", netAmount: 100, vatAmount: 20, ...over } }).then(i => { made.ci.push(i.id); return i; });
    const early = await inv({ reference: "ZW-1", createdAt: new Date(c0.getTime() - 3600e3) });
    const late = await inv({ reference: "ZW-2", entityId: shared.id, createdAt: new Date(c0.getTime() + 3600e3) });
    const waiting = await inv({ reference: "ZW-3", approval: "waiting", createdAt: new Date(c0.getTime() - 7200e3) });
    const tooLate = await inv({ reference: "ZW-4", createdAt: new Date(c1.getTime() + 3600e3) });

    list = await json(await a("/api/finance/payment-runs"));
    const runs = await db.paymentRun.findMany({ where: { standing: true, entityId: E.id }, include: { items: true }, orderBy: { cutoffAt: "asc" } });
    ok(runs.length === 3 && runs.some(r => r.cutoffAt.getTime() === c0.getTime()) && runs.some(r => r.cutoffAt.getTime() === c1.getTime()) && list.some(r => r.id === runs[0].id && r.standing) && runs.every(r => /^ZWP \d+$/.test(r.code ?? "")), "the Hub makes this Friday's run and the next two for the account by itself, named ZWP 1, ZWP 2…");
    const r0 = runs.find(r => r.cutoffAt.getTime() === c0.getTime()), r1 = runs.find(r => r.cutoffAt.getTime() === c1.getTime());
    const on0 = r0.items.map(i => i.invoiceId), on1 = r1.items.map(i => i.invoiceId);
    ok(on0.includes(early.id) && !on0.includes(late.id) && on1.includes(late.id), "an invoice in by Wednesday 12:00 goes on that Friday's run; one after, on the next (companies sharing the account too)");
    ok(!on0.includes(waiting.id) && !on1.includes(tooLate.id) && !on0.includes(tooLate.id), "invoices still waiting for their budget owner, or in after both cut-offs, aren't on a run");
    const view = await json(await a(`/api/finance/payment-runs/${r0.id}`));
    ok(view.standing === true && view.waiting?.some(w => w.id === waiting.id), "the run shows what came in by its cut-off but still waits for approval");

    await db.companyInvoice.update({ where: { id: waiting.id }, data: { approval: "approved" } });
    await a("/api/finance/payment-runs");
    ok(!!(await db.paymentRunItem.findFirst({ where: { runId: r0.id, invoiceId: waiting.id } })), "once its budget owner approves it, it joins the run");

    // Finance takes one off: it stays off
    const keepIds = (await db.paymentRunItem.findMany({ where: { runId: r0.id } })).map(i => i.invoiceId).filter(id => id !== early.id);
    let r = await send(`/api/finance/payment-runs/${r0.id}`, "PATCH", { items: keepIds.map(invoiceId => ({ invoiceId })) });
    await a("/api/finance/payment-runs");
    const off = await json(r);
    ok(r.status === 200 && !(await db.paymentRunItem.findFirst({ where: { runId: r0.id, invoiceId: early.id } })), "an invoice Finance takes off isn't added back by the Hub");
    ok(off.moved?.count === 1 && !!(await db.paymentRunItem.findFirst({ where: { runId: r1.id, invoiceId: early.id } })), "it moves straight onto next week's run (Toby, 18 Dec 2026)");
    await db.paymentRunItem.deleteMany({ where: { runId: r1.id, invoiceId: early.id } }); // free again, to put it back below
    r = await send(`/api/finance/payment-runs/${r0.id}`, "PATCH", { items: [] });
    ok(r.status === 200, "a weekly run can be emptied (it's kept for its Friday)");
    ok((await send(`/api/finance/payment-runs/${r0.id}/approve`, "POST")).status === 409, "an empty run can't be approved");
    ok((await a(`/api/finance/payment-runs/${r0.id}`, { method: "DELETE" })).status === 409, "a weekly run can't be deleted");
    r = await send(`/api/finance/payment-runs/${r0.id}`, "PATCH", { items: [{ invoiceId: early.id }] });
    ok(r.status === 200 && JSON.parse((await db.paymentRun.findUnique({ where: { id: r0.id } })).leftOut).join() === String(waiting.id), "put back by hand, it's back on (what's still off stays off)");

    // Approved: settled, nothing more added
    r = await send(`/api/finance/payment-runs/${r0.id}/approve`, "POST");
    const extra = await inv({ reference: "ZW-5", createdAt: new Date(c0.getTime() - 60e3) });
    await a("/api/finance/payment-runs");
    ok(r.status === 200 && !(await db.paymentRunItem.findFirst({ where: { runId: r0.id, invoiceId: extra.id } })) && !!(await db.paymentRunItem.findFirst({ where: { runId: r1.id, invoiceId: extra.id } })), "once approved, nothing more is added: a late approval goes on next week's run");

    // A weekly run past its pay day, never paid and no Wise file: cleared, what was on it moves on
    const old = await db.paymentRun.create({ data: { number: 990000 + (E.id % 9000), payOn: new Date(Date.now() - 8 * 86400e3), entityId: E.id, standing: true, cutoffAt: new Date(Date.now() - 10 * 86400e3) } });
    const stuck = await inv({ reference: "ZW-6", createdAt: new Date(Date.now() - 11 * 86400e3) });
    await db.paymentRunItem.create({ data: { runId: old.id, invoiceId: stuck.id, amount: 120 } });
    await a("/api/finance/payment-runs");
    const moved = await db.paymentRunItem.findFirst({ where: { invoiceId: stuck.id }, include: { run: true } });
    ok(!(await db.paymentRun.findUnique({ where: { id: old.id } })) && moved?.run.standing && moved.run.status === "draft", "an unpaid weekly run past its pay day clears itself and its invoices go on the next run");
  } finally {
    await db.paymentRun.deleteMany({ where: { entityId: { in: made.ents } } }).catch(() => {});
    if (made.ci.length) await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made.ents.slice().reverse() } } }).catch(() => {});
    if (before) await db.setting.update({ where: { key: "payment_runs_weekly" }, data: { value: before.value } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: "payment_runs_weekly" } }).catch(() => {});
  }
});
