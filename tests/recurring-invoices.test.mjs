import crypto from "crypto";
import { run } from "./lib.mjs";
import { nextAfter } from "../lib/recurringCore.ts";
import { catchUpRecurring } from "../lib/recurringRun.ts";

// Repeating invoices (13 Dec 2026, Toby: make a draft and tell Finance). The hourly catch-up runs here
// with a stand-in draft maker, so nobody is notified. Made-up ZZ client, removed at the end.
export default () => run("recurring-invoices", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const d = s => new Date(`${s}T00:00:00Z`);
  const iso = x => x.toISOString().slice(0, 10);
  ok(iso(nextAfter(d("2026-01-15"), "month")) === "2026-02-15", "monthly: same day next month");
  ok(iso(nextAfter(d("2026-01-31"), "month")) === "2026-02-28" && iso(nextAfter(d("2026-02-28"), "month", 31)) === "2026-03-31", "made on the 31st: last day of short months, back to the 31st after");
  ok(iso(nextAfter(d("2026-11-30"), "quarter")) === "2027-02-28", "every 3 months, over a year end");
  ok(iso(nextAfter(d("2026-12-10"), "week")) === "2026-12-17" && iso(nextAfter(d("2028-02-29"), "year")) === "2029-02-28", "weekly and yearly (29 Feb)");

  const a = await login(users[3].email);
  const json = res => res.json().catch(() => ({}));
  const send = (path, method, body) => a(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { client: null, recs: [], invoices: [] };
  try {
    const c = await db.client.create({ data: { name: `ZZ Example Storage Client ${tag}`, type: "promoter", paymentTermsDays: 14 } });
    made.client = c.id;
    const body = { clientId: c.id, description: "ZZ Storage, bay 4", every: "month", nextDate: "2026-10-31", lines: [{ description: "ZZ Storage bay", quantity: 1, unitPrice: 250, vatRate: 20 }] };
    ok((await send("/api/finance/recurring", "POST", { ...body, lines: [] })).status === 400, "needs at least one line");
    ok((await send("/api/finance/recurring", "POST", { ...body, every: "fortnight" })).status === 400, "needs a known how-often");
    let res = await send("/api/finance/recurring", "POST", body);
    const r = await json(res);
    if (r.id) made.recs.push(r.id);
    ok(res.status === 201 && r.every === "month", "a repeating invoice is saved");
    const list = await json(await a("/api/finance/recurring"));
    ok(Array.isArray(list) && list.some(x => x.id === r.id && x.lines[0].unitPrice === 250 && x.client.name === c.name), "it's listed with its lines");

    // Make one now: a real draft from its lines, schedule unchanged
    res = await send(`/api/finance/recurring/${r.id}/run`, "POST");
    const now = await json(res);
    if (now.invoiceId) made.invoices.push(now.invoiceId);
    const inv = now.invoiceId ? await db.companyInvoice.findUnique({ where: { id: now.invoiceId }, include: { lines: true } }) : null;
    ok(res.status === 201 && inv?.status === "draft" && !inv.number && inv.recurringId === r.id && inv.netAmount === 250 && inv.vatAmount === 50 && inv.lines.length === 1, "Make one now: a draft with its lines (net £250, VAT £50), no number yet");
    ok(inv && Math.round((inv.dueDate - inv.issueDate) / 864e5) === 14, "due on the client's 14-day terms");
    ok(iso((await db.recurringInvoice.findUnique({ where: { id: r.id } })).nextDate) === "2026-10-31", "Make one now doesn't move the schedule");

    // The hourly catch-up: missed Oct 31 + Nov 30, and an end date on Dec 1
    await send(`/api/finance/recurring/${r.id}`, "PUT", { endDate: "2026-12-01" });
    const drafts = [];
    const maker = async (id, on) => { const x = await db.companyInvoice.create({ data: { type: "sales", status: "draft", party: c.name, clientId: c.id, description: "ZZ", issueDate: on, recurringId: id } }); made.invoices.push(x.id); drafts.push(iso(on)); return x.id; };
    const out = await catchUpRecurring(db, d("2026-12-13"), maker, [r.id]);
    const after = await db.recurringInvoice.findUnique({ where: { id: r.id } });
    ok(drafts.join(",") === "2026-10-31,2026-11-30" && out[0]?.invoiceIds.length === 2, "missed dates are caught up (31 Oct, 30 Nov)");
    ok(!after.active && out[0].ended && after.made === 2, "past its last date: it stops, and says that was the last one");
    ok(!(await catchUpRecurring(db, d("2026-12-13"), maker, [r.id])).length, "a second run makes nothing more");

    // Pause, start again, delete (its invoices stay)
    res = await send(`/api/finance/recurring/${r.id}`, "PUT", { active: true, endDate: null, nextDate: "2027-01-31" });
    ok(res.status === 200 && (await db.recurringInvoice.findUnique({ where: { id: r.id } })).active, "can be started again with a new date");
    ok((await send(`/api/finance/recurring/${r.id}`, "PUT", { nextDate: "2027-01-31", endDate: "2027-01-01" })).status === 400, "an end date before the next one is refused");
    res = await send(`/api/finance/recurring/${r.id}`, "DELETE");
    const kept = await db.companyInvoice.count({ where: { id: { in: made.invoices } } });
    ok(res.status === 200 && kept === made.invoices.length, "deleting it keeps the invoices it made");
    made.recs = made.recs.filter(x => x !== r.id);
  } finally {
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } }).catch(() => {});
    await db.recurringInvoice.deleteMany({ where: { id: { in: made.recs } } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client } }).catch(() => {});
  }
});
