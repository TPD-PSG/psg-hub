import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { tidyBankRead, differsFromSaved } from "../lib/bankFromInvoice.ts";

// Bank details from the Supplier Register (10 Dec 2026): Finance and admins see which suppliers have
// bank details (never the numbers) and can add them there; AI can read them off an invoice to fill the
// form. This test never calls the AI: it checks the tidying, the access rules and the "no file" answers.
// Own test data (example.test / ZZ names), removed at the end.
export default () => run("supplier-register-bank", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3], member = users[2];
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(4).toString("hex");
  const made = [];
  try {
    // ── Tidying what the AI read ──────────────────────────────────────────
    let t = tidyBankRead({ accountName: "  Example  Hire Ltd ", sortCode: "12 34 56", accountNumber: "1234 5678", iban: "gb29 nwbk 6016 1331 9268 19" });
    ok(t.accountName === "Example Hire Ltd" && t.sortCode === "12-34-56" && t.accountNumber === "12345678" && t.iban === "GB29NWBK60161331926819", "a full read is tidied");
    t = tidyBankRead({ accountName: null, sortCode: "12-34", accountNumber: "1234567", iban: "not an iban" });
    ok(t.sortCode === null && t.accountNumber === null && t.iban === null && t.accountName === null, "half-numbers are dropped, not guessed");
    ok(tidyBankRead(null).sortCode === null, "nothing read is fine");
    ok(differsFromSaved({ sortCode: "12-34-56", accountNumber: "12345678" }, { sortCode: "65-43-21", accountNumber: "12345678" }), "a different sort code from the saved one is flagged");
    ok(!differsFromSaved({ sortCode: "12-34-56", accountNumber: "12345678" }, { sortCode: "123456", accountNumber: "12345678" }), "the same details written differently are not flagged");
    ok(!differsFromSaved({ sortCode: "12-34-56", accountNumber: "12345678" }, null), "nothing saved yet is not flagged");

    // ── Which suppliers have bank details, on the register ────────────────
    const withBank = await db.supplier.create({ data: { name: `ZZ Bank Supplier ${tag}`, category: "other" } });
    const without = await db.supplier.create({ data: { name: `ZZ No Bank Supplier ${tag}`, category: "other" } });
    made.push(withBank.id, without.id);
    const a = await login(admin.email);
    let r = await a(`/api/finance/suppliers/${withBank.id}/bank`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountName: "ZZ Bank Supplier", sortCode: "12-34-56", accountNumber: "12345678", receiverType: "BUSINESS" }) });
    ok(r.status === 200, "admin saves bank details from the register's form");
    r = await a("/api/suppliers/spend");
    const j = await json(r);
    ok(r.status === 200 && j.bank?.[withBank.id] === "set" && !j.bank?.[without.id], "the register is told which suppliers have bank details");
    ok(!JSON.stringify(j).includes("12345678"), "but never the account number");

    const m = await login(member.email);
    r = await m("/api/suppliers/spend");
    ok(r.status === 403, "staff without Finance don't get it");
    r = await m(`/api/finance/suppliers/${without.id}/bank/read`, { method: "POST" });
    ok(r.status === 403, "staff without Finance can't read invoices for bank details");

    // ── Reading from an invoice (no AI call in these cases) ────────────────
    r = await a(`/api/finance/suppliers/${without.id}/bank/read`, { method: "POST" });
    ok(r.status === 404 && (await json(r)).error.includes("no invoice"), "no invoice with a file: says so and asks for a PDF or photo");
    const fd = new FormData(); fd.append("file", new Blob(["hello"], { type: "text/plain" }), "notes.txt");
    r = await fetch(`${BASE}/api/finance/suppliers/${without.id}/bank/read`, { method: "POST", body: fd, headers: { cookie: a.cookie } }); // the helper forces JSON
    const tj = await json(r);
    ok(r.status === 400 && String(tj.error).includes("PDF"), `a text file is refused before any AI call (${r.status} ${tj.error})`);
  } finally {
    if (made.length) {
      await db.notification.deleteMany({ where: { kind: "supplier_bank_changed", title: { contains: `ZZ Bank Supplier ${tag}` } } }).catch(() => {});
      await db.supplierBankChange.deleteMany({ where: { supplierId: { in: made } } }).catch(() => {});
      await db.supplierBank.deleteMany({ where: { supplierId: { in: made } } }).catch(() => {});
      await db.supplier.deleteMany({ where: { id: { in: made } } }).catch(() => {});
    }
  }
});
