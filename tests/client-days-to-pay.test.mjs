import { run } from "./lib.mjs";
import { paidSummary } from "../lib/clientSummaryCore.ts";

// Clients: how quickly they pay, against their terms (14 Dec 2026)
export default () => run("client-days-to-pay", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const d = s => new Date(`${s}T12:00:00Z`);
  const ps = paidSummary([
    { kind: "invoice", number: "1", issueDate: d("2026-10-01"), createdAt: d("2026-10-01"), dueDate: d("2026-10-31"), gross: 100, paidAmount: 100, payments: [{ amount: 100, paidOn: d("2026-11-20") }] },
    { kind: "invoice", number: "2", issueDate: d("2026-11-01"), createdAt: d("2026-11-01"), dueDate: d("2026-12-01"), gross: 100, paidAmount: 100, payments: [{ amount: 100, paidOn: d("2026-11-15") }] },
  ], d("2026-12-14"));
  ok(ps.avgDaysToPay === 32 && ps.avgDaysLate === 10, "days to pay (50 and 14 → 32) and days after the due date (20 and on time → 10)");
  const made = { client: null, inv: [] };
  try {
    const c = await db.client.create({ data: { name: "ZZ Slow Payer Ltd", type: "other" } }); made.client = c.id;
    const day = n => new Date(Date.now() + n * 86400e3);
    const inv = await db.companyInvoice.create({ data: { type: "sales", description: "ZZ work", party: c.name, clientId: c.id, number: `ZZ-DTP-${c.id}`, netAmount: 100, vatAmount: 20, issueDate: day(-60), dueDate: day(-30), status: "paid", paidAt: day(-10), paidAmount: 120, payments: { create: [{ amount: 120, paidOn: day(-10) }] } } });
    made.inv.push(inv.id);
    const a = await login(admin.email), m = await login(member.email);
    const j = await (await a("/api/clients/summary")).json();
    const row = j.rows?.find(r => r.id === c.id);
    ok(row && row.avgDaysToPay === 50 && row.avgDaysLate === 20 && row.paidCount === 1, "Finance see on the list how long they take to pay, and how late");
    const mj = await (await m("/api/clients/summary")).json();
    const mrow = mj.rows?.find(r => r.id === c.id);
    ok(mrow && mrow.avgDaysToPay === undefined, "people without Finance don't");
    const page = await (await a(`/clients/${c.id}`)).text();
    ok(page.includes("20 days after the due date"), "the client's page says how late they pay");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (made.inv.length) await db.companyInvoice.deleteMany({ where: { id: { in: made.inv } } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client } }).catch(() => {});
  }
});
