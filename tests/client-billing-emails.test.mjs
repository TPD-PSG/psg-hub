import crypto from "crypto";
import { run } from "./lib.mjs";

// A client's billing email can hold several addresses (12 Dec 2026, Toby): saved tidy (commas, no repeats, up to 5),
// and an invoice's Send fills them all in. A made-up ZZ client, removed at the end.
export default () => run("client-billing-emails", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const a = await login(users[3].email);
  const tag = crypto.randomBytes(3).toString("hex");
  let id = null, inv = null;
  try {
    const c = await db.client.create({ data: { name: `ZZ Example Emails ${tag}`, type: "promoter" } });
    id = c.id;
    await a(`/api/clients/${id}`, { method: "PUT", body: JSON.stringify({ billingEmail: " accounts@example.test; finance@example.test ,Accounts@example.test " }) });
    const now = await db.client.findUnique({ where: { id } });
    ok(now.billingEmail === "accounts@example.test, finance@example.test", "several billing emails are saved with commas, no repeats");
    inv = await db.companyInvoice.create({ data: { type: "sales", status: "draft", number: `ZZ-${tag}`, party: c.name, description: "ZZ", clientId: id, netAmount: 10, vatAmount: 2, issueDate: new Date() } });
    const d = await (await a(`/api/invoices/${inv.id}/send`)).json().catch(() => ({}));
    ok(d.to === "accounts@example.test, finance@example.test", "sending an invoice fills in all of them");
  } finally {
    if (inv) await db.companyInvoice.delete({ where: { id: inv.id } }).catch(() => {});
    if (id) await db.client.delete({ where: { id } }).catch(() => {});
  }
});
