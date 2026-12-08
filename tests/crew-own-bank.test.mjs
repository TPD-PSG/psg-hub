import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// Crew and freelancers type their own bank details (8 Dec 2026): on the private details link and in the
// crew app (Me). Saved on the supplier record they're paid through (made for them), encrypted, logged
// with their name, Finance told; payment runs warn until Finance ticks it checked by phone.
// Own test data (example.test), removed at the end. No real email.
export default () => run("crew-own-bank", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3], member = users[2];
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-bank-${tag}@example.test`;
  const made = { crew: [], users: [], suppliers: [] };
  const post = (path, body) => anon(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    const a = await login(admin.email);
    const until = new Date(Date.now() + 86_400_000);
    const tokA = crypto.randomBytes(24).toString("base64url"), tokB = crypto.randomBytes(24).toString("base64url");
    const insured = { insuranceProvider: "Example Insurer", insuranceExpiry: new Date(Date.now() + 200 * 86_400_000) }; // so the link doesn't ask for insurance here
    const c = await db.crew.create({ data: { name: "ZZ Bank Ann", discipline: "LX", workerType: "crew", isFreelance: false, email, detailsToken: tokA, detailsUntil: until, ...insured } });
    const plain = await db.crew.create({ data: { name: "ZZ Bank Bob", discipline: "Sound", workerType: "freelancer", email: `crew-bank-b-${tag}@example.test`, detailsToken: tokB, detailsUntil: until, ...insured } });
    made.crew.push(c.id, plain.id);

    // ── The private details link ──────────────────────────────────────────
    let r = await post(`/api/crew-details/${tokA}`, { diet: "Vegan", bank: { accountName: "Ann Bank", sortCode: "12-34", accountNumber: "12345678" } });
    ok(r.status === 400 && (await json(r)).error.includes("sort code"), "a half-right sort code is refused");
    ok(!(await db.crewPrivate.findUnique({ where: { crewId: c.id } })) && !!(await db.crew.findUnique({ where: { id: c.id } })).detailsToken, "and nothing is saved, so the link still works");
    r = await post(`/api/crew-details/${tokA}`, { diet: "Vegan", bank: { accountName: " Ann  Bank ", sortCode: "12-34-56", accountNumber: "1234 5678", receiverType: "PERSON" } });
    ok(r.status === 200, "with right bank details it saves");
    const ann = await db.crew.findUnique({ where: { id: c.id }, select: { supplierId: true, detailsToken: true } });
    if (ann.supplierId) made.suppliers.push(ann.supplierId);
    const row = ann.supplierId && await db.supplierBank.findUnique({ where: { supplierId: ann.supplierId } });
    ok(!!row && row.accountName === "Ann Bank" && row.sortCode.startsWith("s1.") && !row.accountNumber.includes("12345678") && row.byThemselves && !row.checkedAt && row.updatedById === null, "a supplier record is made for them; the numbers are stored encrypted, marked as typed by them and not checked");
    ok(ann.detailsToken === null, "the link then stops working");
    const log = await db.supplierBankChange.findFirst({ where: { supplierId: ann.supplierId, what: "added" } });
    ok(log && log.byName === "ZZ Bank Ann" && log.byId === null && !log.after.includes("12345678"), "the change log says they added it, without the full number");
    ok((await db.notification.count({ where: { userId: admin.id, title: "ZZ Bank Ann added their own bank details" } })) === 1, "Finance is told");
    r = await post(`/api/crew-details/${tokB}`, { diet: "None", bank: { accountName: "", sortCode: "", accountNumber: "" } });
    const bob = await db.crew.findUnique({ where: { id: plain.id }, select: { supplierId: true } });
    ok(r.status === 200 && !bob.supplierId, "bank details are optional on the link");

    // ── Finance sees it, and ticks it checked ─────────────────────────────
    let d = await json(await a(`/api/crew/${c.id}/private`));
    ok(d.bank && d.bank.byThemselves === true && d.bank.needsCheck === true && d.bank.masked === "••••5678", "their profile shows the account as typed by them and not checked");
    const m = await login(member.email);
    ok((await m(`/api/finance/suppliers/${ann.supplierId}/bank`, { method: "POST", body: JSON.stringify({ checked: true }) })).status === 403, "only Finance can tick it checked");
    r = await a(`/api/finance/suppliers/${ann.supplierId}/bank`, { method: "POST", body: JSON.stringify({ checked: true }) });
    d = await json(r);
    ok(r.status === 200 && d.bank.needsCheck === false && d.bank.checkedBy && (await db.supplierBankChange.count({ where: { supplierId: ann.supplierId, what: "checked" } })) === 1, "Finance ticks it checked by phone, and that's logged");

    // ── The crew app ──────────────────────────────────────────────────────
    const inv = await json(await a(`/api/crew/${c.id}/app-invite`, { method: "POST" }));
    const token = inv.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const u = await db.user.findUnique({ where: { email } });
    if (u) made.users.push(u.id);
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });

    ok((await a("/api/crew-app/me/bank")).status === 403, "the crew app's bank page is for crew logins only");
    d = await json(await me("/api/crew-app/me/bank"));
    ok(d.bank && d.bank.masked === "••••5678" && d.bank.sortCode === "12-34-56" && !JSON.stringify(d).includes("12345678"), "they see their account with only the last 4 digits");
    r = await me("/api/crew-app/me/bank", { method: "PUT", body: JSON.stringify({ accountName: "Ann Bank", sortCode: "65-43-21", accountNumber: "87654321", receiverType: "PERSON" }) });
    d = await json(r);
    const after = await db.supplierBank.findUnique({ where: { supplierId: ann.supplierId } });
    ok(r.status === 200 && d.bank.masked === "••••4321" && after.byThemselves && !after.checkedAt, "they change it in the crew app, and it needs checking again");
    ok((await db.notification.count({ where: { userId: admin.id, title: "ZZ Bank Ann changed their own bank details" } })) === 1, "Finance is told about the change");
    ok((await db.supplierBankChange.findFirst({ where: { supplierId: ann.supplierId, what: "changed" } }))?.byName === "ZZ Bank Ann", "and it's logged with their name");
    ok((await me("/api/crew-app/me/bank", { method: "PUT", body: JSON.stringify({ accountName: "Ann", sortCode: "123456", accountNumber: "123" }) })).status === 400, "a short account number is refused");
    ok((await me(`/api/finance/suppliers/${ann.supplierId}/bank`, { method: "POST", body: JSON.stringify({ checked: true }) })).status !== 200, "and they can't tick their own as checked");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: "ZZ Bank " } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: made.suppliers } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { name: { startsWith: "ZZ Bank " } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
