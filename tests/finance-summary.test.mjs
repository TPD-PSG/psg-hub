import { run } from "./lib.mjs";
import { headline, vatDue } from "../lib/financeSummaryCore.ts";

// Finance summary front page (13 Dec 2026): the headline sums, then the page's figures from the server.
export default () => run("finance-summary", async ({ users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const today = new Date("2026-12-13T15:00:00Z");
  const h = headline(
    [{ net: 1000, vat: 200, paid: 0, due: new Date("2026-12-01") }, { net: 500, vat: 100, paid: 100, due: new Date("2026-12-31") }, { net: 50, vat: 10, paid: 60, due: new Date("2026-11-01") }],
    [{ net: 100, vat: 20, paid: 0, due: new Date("2026-12-10") }, { net: 200, vat: 40, paid: 40, due: new Date("2026-12-20") }, { net: 300, vat: 60, paid: 0, due: new Date("2026-12-21") }, { net: 9, vat: 0, paid: 0, due: null }],
    today);
  ok(h.owed === 1700 && h.overdue === 1200 && h.overdueCount === 1, "owed to us, with what's past due (paid ones left out)");
  ok(h.toPay === 320 && h.toPayCount === 2, "to pay: due within 7 days, overdue included, part-paid counted as what's left");
  ok(vatDue("2026-09-30") === "2026-11-07" && vatDue("2026-12-31") === "2027-02-07", "VAT due a month and seven days after the quarter");
  const a = await login(users[3].email);
  const r = await a("/api/finance/summary");
  const j = await r.json();
  ok(r.status === 200 && typeof j.owed === "number" && j.waiting && ["bank", "emailed", "payruns", "approvals", "drafts", "todos"].every(k => typeof j.waiting[k] === "number") && /^\d{4}-\d{2}-\d{2}$/.test(j.vat.due), "the summary page gets its figures and waiting counts");
  const out = await anon("/api/finance/summary");
  ok(out.status === 401 || out.status === 403 || (out.status >= 300 && out.status < 400), "not open without signing in");
});
