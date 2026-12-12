import crypto from "crypto";
import { run } from "./lib.mjs";
import { activityLine, wiseBalances, wiseBusinesses } from "../lib/wiseCore.ts";

// Several Wise business accounts (13 Dec 2026: PSG and TWS each have one, with currencies and jars). Reading
// them, giving each a company, a page per company, and matching each company's lines only to its own
// invoices. ZZ companies, made-up account ids and 2099 dates; all removed and the settings put back at the end.
export default () => run("wise-accounts", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const fake = async url => {
    const u = String(url);
    if (u.endsWith("/v2/profiles")) return new Response(JSON.stringify([{ id: 1, type: "PERSONAL" }, { id: 7, type: "BUSINESS", fullName: "ZZ Example Group Ltd" }, { id: 8, type: "BUSINESS", details: { name: "ZZ Example Workshop Ltd" } }]), { status: 200 });
    if (u.includes("/v4/profiles/7/balances")) return new Response(JSON.stringify([{ currency: "GBP", type: "STANDARD", amount: { value: 100 } }, { currency: "GBP", type: "SAVINGS", name: "ZZ VAT jar", amount: { value: 40 } }, { currency: "USD", type: "STANDARD", amount: { value: 9 } }]), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  const biz = await wiseBusinesses({ token: "zz", privateKey: null, fetch: fake });
  ok(biz.length === 2 && biz[0].id === 7 && biz[0].name === "ZZ Example Group Ltd" && biz[1].name === "ZZ Example Workshop Ltd", "every business account the token sees is read, with its name");
  const bals = await wiseBalances({ token: "zz", privateKey: null, fetch: fake, profileId: 7 });
  ok(bals.length === 3 && bals[1].jar === "ZZ VAT jar" && bals[0].jar === null && bals[2].currency === "USD", "currency balances and jars are both read, jars by name");
  const usd = { id: "u1", type: "TRANSFER", title: "ZZ US Client", primaryAmount: "<positive>+ 500 USD</positive>", status: "COMPLETED" };
  ok(activityLine(usd, null)?.currency === "USD" && activityLine(usd) === null, "every currency comes in when asked (pounds and euros only by default)");
  ok(activityLine({ id: "j1", type: "INTERBALANCE", title: "To ZZ VAT jar", primaryAmount: "- 40 GBP", status: "COMPLETED" }, null) === null, "moving money into a jar is still left out");

  const a = await login(users[3].email);
  const json = r => r.json().catch(() => ({}));
  const post = body => a("/api/finance/bank", { method: "POST", body: JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const KEYS = ["wise.accounts", "wise.accountBalances"];
  const saved = await db.setting.findMany({ where: { key: { in: KEYS } } });
  const ents = [], invIds = [];
  const P1 = 900000000 + crypto.randomInt(1e6), P2 = P1 + 1;
  try {
    const A = await db.entity.create({ data: { name: `ZZ Example Co A ${tag}` } }); ents.push(A.id);
    const B = await db.entity.create({ data: { name: `ZZ Example Co B ${tag}` } }); ents.push(B.id);
    await db.setting.upsert({ where: { key: "wise.accounts" }, update: { value: JSON.stringify([{ id: P1, name: "ZZ Wise A", entityId: null }, { id: P2, name: "ZZ Wise B", entityId: null }]) }, create: { key: "wise.accounts", value: JSON.stringify([{ id: P1, name: "ZZ Wise A", entityId: null }, { id: P2, name: "ZZ Wise B", entityId: null }]) } });
    await db.setting.upsert({ where: { key: "wise.accountBalances" }, update: { value: JSON.stringify({ at: new Date().toISOString(), accounts: [{ id: P1, list: [{ currency: "GBP", value: 100, jar: null }, { currency: "GBP", value: 40, jar: "ZZ jar" }, { currency: "USD", value: 9, jar: null }] }] }) }, create: { key: "wise.accountBalances", value: JSON.stringify({ at: new Date().toISOString(), accounts: [{ id: P1, list: [{ currency: "GBP", value: 100, jar: null }, { currency: "GBP", value: 40, jar: "ZZ jar" }, { currency: "USD", value: 9, jar: null }] }] }) } });
    const day = new Date("2099-07-01T12:00:00Z");
    await db.bankLine.create({ data: { externalId: `ZZACC1-${tag}`, date: day, amount: 33, currency: "GBP", counterparty: "ZZ someone", direction: "in", wiseProfileId: P1 } });

    ok((await post({ action: "entity", profileId: 123, entityId: A.id })).status === 400, "only an account the Hub has read can be given a company");
    ok((await post({ action: "entity", profileId: P1, entityId: A.id })).status === 200, "Finance gives a Wise account its company");
    ok((await db.bankLine.findUnique({ where: { externalId: `ZZACC1-${tag}` } }))?.entityId === A.id, "lines already read from that account move to that company");
    const bb = await db.bankBalance.findMany({ where: { entityId: A.id } });
    ok(bb.length === 1 && bb[0].amount === 140, "its pounds, jar included, fill in that company's bank balance (dollars left out)");
    await post({ action: "entity", profileId: P2, entityId: B.id });

    const st = await json(await a(`/api/finance/bank?entity=${A.id}`));
    ok(st.status?.accounts?.length === 2 && st.status.accounts[0].list?.length === 3 && st.status.accounts[0].entityId === A.id, "the Bank page lists each account with its balances and company");
    ok(st.fresh?.some(l => l.externalId === `ZZACC1-${tag}`), "company A's page shows A's line");
    const stB = await json(await a(`/api/finance/bank?entity=${B.id}`));
    ok(!stB.fresh?.some(l => l.externalId === `ZZACC1-${tag}`), "company B's page doesn't");
    ok(st.waiting?.some(w => w.entityId === A.id && w.count >= 1), "each company's count of lines waiting is given for its tab");

    // Matching stays within the company: B's supplier invoice, paid from A's account, isn't matched by itself
    const bill = await db.companyInvoice.create({ data: { type: "purchase", party: `ZZ Example Supplier ${tag}`, description: "ZZ", issueDate: day, status: "received", reference: `ZZBILL${tag}`, netAmount: 100, vatAmount: 20, entityId: B.id } });
    invIds.push(bill.id);
    const head = "TransferWise ID,Date,Amount,Currency,Description,Payment Reference,Payer Name,Payee Name,Merchant,Transaction Details Type";
    await json(await post({ action: "csv", entityId: A.id, csv: `${head}\nZZACC2-${tag},01-07-2099,-120.00,GBP,Sent,ZZBILL${tag},,ZZ Example Supplier ${tag},,TRANSFER` }));
    const l2 = await db.bankLine.findUnique({ where: { externalId: `ZZACC2-${tag}` } });
    ok(l2?.entityId === A.id && l2.status === "new", "a payment from company A's account isn't matched to company B's invoice by itself");
    await json(await post({ action: "csv", entityId: B.id, csv: `${head}\nZZACC3-${tag},01-07-2099,-120.00,GBP,Sent,ZZBILL${tag},,ZZ Example Supplier ${tag},,TRANSFER` }));
    const l3 = await db.bankLine.findUnique({ where: { externalId: `ZZACC3-${tag}` } });
    ok(l3?.entityId === B.id && l3.status === "matched" && l3.invoiceId === bill.id, "from company B's own account it is (the other company's same-day payment doesn't count as a copy)");
    const s2 = await json(await a(`/api/finance/bank?entity=${A.id}`));
    ok(!(s2.out?.find(l => l.externalId === `ZZACC2-${tag}`)?.suggestions ?? []).some(x => x.id === bill.id), "and the other company's invoice isn't suggested on A's page");
  } finally {
    await db.bankLine.deleteMany({ where: { externalId: { endsWith: tag } } });
    if (invIds.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: invIds } } }); await db.companyInvoice.deleteMany({ where: { id: { in: invIds } } }); }
    if (ents.length) { await db.bankBalance.deleteMany({ where: { entityId: { in: ents } } }); await db.entity.deleteMany({ where: { id: { in: ents } } }); }
    await db.setting.deleteMany({ where: { key: { in: KEYS } } });
    for (const s of saved) await db.setting.create({ data: { key: s.key, value: s.value } });
    const left = await db.bankLine.count({ where: { externalId: { endsWith: tag } } }) + await db.entity.count({ where: { name: { endsWith: tag } } });
    ok(left === 0, "nothing left behind");
  }
});
