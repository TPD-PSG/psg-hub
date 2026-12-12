import crypto from "crypto";
import { run } from "./lib.mjs";
import { wiseMoneyIn, suggest, activityIn, wiseActivitiesIn, wiseCsvLines, wiseBalances } from "../lib/wiseCore.ts";
import { parseCsv } from "../lib/teamtrackImportCore.ts";

// The Wise bank feed (13 Dec 2026). A stand-in Wise (never the real one) that wants statements signed,
// then matching money in to made-up ZZ invoices. All removed at the end.
export default () => run("wise-feed", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const calls = [];
  const res = (status, body, h = {}) => ({ ok: status < 300, status, headers: { get: n => h[n.toLowerCase()] ?? null }, json: async () => body, text: async () => JSON.stringify(body) });
  const fakeWise = async (url, init) => {
    const h = init?.headers ?? {};
    calls.push(url);
    if (h.Authorization !== "Bearer zz-token") return res(401, {});
    if (url.endsWith("/v2/profiles")) return res(200, [{ id: 1, type: "PERSONAL" }, { id: 2, type: "BUSINESS" }]);
    if (url.includes("/v4/profiles/2/balances")) return res(200, [{ id: 10, currency: "GBP" }, { id: 11, currency: "EUR" }, { id: 12, currency: "USD" }]);
    if (url.includes("/balance-statements/")) {
      if (!h["x-2fa-approval"]) return res(403, {}, { "x-2fa-approval": "zz-ott-123" });
      const good = crypto.verify("sha256", Buffer.from(h["x-2fa-approval"]), publicKey, Buffer.from(h["X-Signature"], "base64"));
      if (!good) return res(403, {});
      const gbp = url.includes("/10/");
      return res(200, { transactions: gbp ? [
        { type: "CREDIT", date: "2026-12-10T10:00:00Z", amount: { value: 1200, currency: "GBP" }, referenceNumber: "TRANSFER-1", details: { senderName: "ZZ Example Theatre Ltd", paymentReference: "INV 3140" } },
        { type: "DEBIT", date: "2026-12-10T11:00:00Z", amount: { value: -50, currency: "GBP" }, referenceNumber: "CARD-9", details: { description: "Card" } },
      ] : [{ type: "CREDIT", date: "2026-12-11T10:00:00Z", amount: { value: 300, currency: "EUR" }, referenceNumber: "TRANSFER-2", details: { senderName: "ZZ Euro" } }] });
    }
    return res(404, {});
  };
  const txs = await wiseMoneyIn(new Date("2026-12-01"), new Date("2026-12-12"), { token: "zz-token", privateKey, fetch: fakeWise });
  ok(txs.length === 2 && txs[0].amount === 1200 && txs[0].counterparty === "ZZ Example Theatre Ltd" && txs[0].reference === "INV 3140" && txs[1].currency === "EUR", "reads money in (GBP and EUR), skips money out");
  ok(calls.some(u => u.includes("/profiles/2/")) && !calls.some(u => u.includes("/12/statement")), "uses the business profile; only GBP and EUR balances");
  let err = "";
  try { await wiseMoneyIn(new Date("2026-12-01"), new Date("2026-12-12"), { token: "zz-token", privateKey: null, fetch: fakeWise }); } catch (e) { err = e.message; }
  ok(/make the Hub's key/.test(err), "without the Hub's key it says to make it");
  err = "";
  try { await wiseMoneyIn(new Date(), new Date(), { token: "wrong", privateKey, fetch: fakeWise }); } catch (e) { err = e.message; }
  ok(/WISE_API_TOKEN/.test(err), "a wrong token says so");
  // The activity list: money in only, completed, pounds/euros, HTML stripped
  ok(activityIn({ id: "1", type: "TRANSFER", title: "<strong>ZZ Example Theatre Ltd</strong>", primaryAmount: "<positive>+ 1,200.50 GBP</positive>", status: "COMPLETED", createdOn: "2026-12-10T10:00:00Z" })?.amount === 1200.5, "money in on the activity list is read, with the payer from the title");
  ok(activityIn({ id: "1", type: "TRANSFER", title: "<strong>ZZ Example Theatre Ltd</strong>", primaryAmount: "<positive>+ 1,200.50 GBP</positive>", status: "COMPLETED" })?.counterparty === "ZZ Example Theatre Ltd", "the payer's name has its markup taken off");
  ok(activityIn({ id: "2", type: "CARD_PAYMENT", title: "ZZ Shop", primaryAmount: "45.00 GBP", status: "COMPLETED" }) === null, "a card payment out is skipped");
  ok(activityIn({ id: "3", type: "TRANSFER", title: "ZZ Supplier", primaryAmount: "- 300 GBP", status: "COMPLETED" }) === null, "money out is skipped");
  ok(activityIn({ id: "4", type: "BALANCE_DEPOSIT", title: "ZZ Client", primaryAmount: "500 EUR", status: "IN_PROGRESS" }) === null, "money still on its way is skipped");
  ok(activityIn({ id: "5", type: "BALANCE_DEPOSIT", title: "ZZ Client", primaryAmount: "500 EUR", status: "COMPLETED" })?.currency === "EUR", "a deposit with no sign counts as money in");
  ok(activityIn({ id: "6", type: "BALANCE_DEPOSIT", title: "ZZ Client", primaryAmount: "+500 USD", status: "COMPLETED" }) === null, "dollars are skipped");
  const actFetch = async (url) => url.includes("/v2/profiles") ? res(200, [{ id: 99, type: "BUSINESS" }])
    : url.includes("/activities") ? (url.includes("nextCursor=c2")
      ? res(200, { cursor: null, activities: [{ id: "b", type: "BALANCE_DEPOSIT", title: "ZZ Two", primaryAmount: "+ 80 GBP", status: "COMPLETED", createdOn: "2026-12-11T09:00:00Z" }] })
      : res(200, { cursor: "c2", activities: [{ id: "a", type: "TRANSFER", title: "ZZ One", primaryAmount: "<positive>+ 100 GBP</positive>", status: "COMPLETED", createdOn: "2026-12-10T09:00:00Z" }, { id: "x", type: "CARD_PAYMENT", title: "ZZ Café", primaryAmount: "3 GBP", status: "COMPLETED" }] }))
    : res(404, {});
  // Balances (13 Dec 2026): read without a check, so cash flow can start from them
  const balFetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/v2/profiles")) return new Response(JSON.stringify([{ id: 1, type: "PERSONAL" }, { id: 7, type: "BUSINESS" }]), { status: 200 });
    if (u.includes("/v4/profiles/7/balances")) return new Response(JSON.stringify([{ currency: "GBP", amount: { value: 12345.678, currency: "GBP" } }, { currency: "EUR", amount: { value: 50, currency: "EUR" } }, { currency: "USD" }]), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  const bals = await wiseBalances({ token: "zz-token", privateKey: null, fetch: balFetch });
  ok(bals.length === 2 && bals[0].currency === "GBP" && bals[0].value === 12345.68 && bals[1].value === 50, "the business account's balances are read, to the penny");
  const act = await wiseActivitiesIn(new Date("2026-12-01"), new Date("2026-12-12"), { token: "zz-token", privateKey: null, fetch: actFetch });
  ok(act.txs.length === 3 && act.count.seen === 3 && act.txs[0].externalId === "ACT-a" && act.txs.filter(t => t.direction === "out").length === 1, "the activity list is read page by page, money in and out kept, with a count of what Wise listed");
  // A Wise statement CSV
  const csv = wiseCsvLines(parseCsv("TransferWise ID,Date,Amount,Currency,Description,Payment Reference,Payer Name\nTRANSFER-1,10-12-2026,1500.00,GBP,Received money,INV 3140,ZZ Example Theatre Ltd\nCARD-2,11-12-2026,-12.00,GBP,Card,,\n"));
  ok(Array.isArray(csv) && csv.length === 2 && csv[0].direction === "in" && csv[0].reference === "INV 3140" && csv[0].date.getUTCDate() === 10 && csv[1].direction === "out" && csv[1].amount === 12, "a Wise statement CSV gives money in with the reference and payer, and money out");
  ok("error" in wiseCsvLines(parseCsv("a,b\n1,2\n")), "a file that isn't a Wise statement says so");
  // A refusal says which step and Wise's own reason
  const refuse = async (url, init) => url.includes("/balance-statements/")
    ? (init?.headers?.["x-2fa-approval"] ? res(403, { errors: [{ code: "ZZ_NOT_ALLOWED", message: "ZZ token can't read statements" }] }, { "x-2fa-approval-result": "REJECTED" }) : res(403, {}, { "x-2fa-approval": "zz-ott" }))
    : fakeWise(url, init);
  err = "";
  try { await wiseMoneyIn(new Date("2026-12-01"), new Date("2026-12-12"), { token: "zz-token", privateKey, fetch: refuse }); } catch (e) { err = e.message; }
  ok(/reading the statement/.test(err) && /after signing \(REJECTED\)/.test(err) && /ZZ token can't read statements/.test(err), "a refusal names the step, the signing result and Wise's reason");

  const open = [
    { id: 1, number: "3140", party: "ZZ Example Theatre Ltd", left: 1200, clientName: "ZZ Example Theatre Ltd", accountRef: "ZZTHEA" },
    { id: 2, number: "3141", party: "ZZ Other Co", left: 1200, clientName: null, accountRef: null },
    { id: 3, number: "31", party: "ZZ Tiny", left: 5, clientName: null, accountRef: null },
  ];
  const sg = suggest({ amount: 1200, counterparty: "ZZ EXAMPLE THEATRE LIMITED", reference: "INV 3140", description: null }, open);
  ok(sg[0]?.invoiceId === 1 && sg[0].why.length === 3 && sg[1]?.invoiceId === 2 && !sg.some(s => s.invoiceId === 3), "best match first: number in the reference, amount and payer; 3141 only on amount");
  ok(!suggest({ amount: 99, counterparty: "Someone", reference: "hello", description: null }, open).length, "no suggestion when nothing lines up");

  const a = await login(users[3].email);
  const json = r => r.json().catch(() => ({}));
  const put = (id, body) => a(`/api/finance/bank/${id}`, { method: "PUT", body: JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { inv: [], lines: [] };
  try {
    const inv = await db.companyInvoice.create({ data: { type: "sales", status: "sent", number: `ZZW${tag}`, party: `ZZ Example Payer ${tag}`, description: "ZZ", netAmount: 500, vatAmount: 100, issueDate: new Date("2026-11-01") } });
    made.inv.push(inv.id);
    const mkLine = data => db.bankLine.create({ data: { externalId: `ZZ-${tag}-${made.lines.length}`, currency: "GBP", date: new Date("2026-12-10T10:00:00Z"), amount: 600, ...data } }).then(l => { made.lines.push(l.id); return l; });
    const l1 = await mkLine({ counterparty: `ZZ Example Payer ${tag}`, reference: `ZZW${tag}` });
    const l2 = await mkLine({ amount: 9999, counterparty: "ZZ Big" });
    const l3 = await mkLine({ currency: "EUR", amount: 100 });
    const l4 = await mkLine({ amount: 25, counterparty: "ZZ Interest" });
    const g = await json(await a("/api/finance/bank"));
    const f1 = g.fresh?.find(x => x.id === l1.id);
    ok(f1?.suggestions?.[0]?.invoiceId === inv.id, "the page suggests the right invoice");
    ok((await put(l3.id, { action: "match", invoiceId: inv.id })).status === 400, "euros can't be matched to a pound invoice");
    ok((await put(l2.id, { action: "match", invoiceId: inv.id })).status === 400, "more than is owed is refused");
    let r = await put(l1.id, { action: "match", invoiceNumber: `ZZW${tag}` });
    const after = await db.companyInvoice.findUnique({ where: { id: inv.id }, include: { payments: true } });
    const line = await db.bankLine.findUnique({ where: { id: l1.id } });
    ok(r.status === 200 && after.status === "paid" && after.payments[0]?.amount === 600 && !after.payments[0].fromSage && line.status === "matched" && line.paymentId === after.payments[0].id, "matching records the payment (paid in full) and it'll go to Sage");
    ok((await put(l1.id, { action: "match", invoiceId: inv.id })).status === 409, "can't be matched twice");
    r = await put(l1.id, { action: "undo" });
    const undone = await db.companyInvoice.findUnique({ where: { id: inv.id }, include: { payments: true } });
    ok(r.status === 200 && undone.status !== "paid" && !undone.payments.length && (await db.bankLine.findUnique({ where: { id: l1.id } })).status === "new", "Undo takes the payment off and puts the line back");
    r = await put(l4.id, { action: "ignore" });
    ok(r.status === 200 && (await db.bankLine.findUnique({ where: { id: l4.id } })).status === "ignored", "Not a client payment sets it aside");
    ok((await a("/api/finance/bank", { method: "POST", body: JSON.stringify({ action: "check" }) })).status === 502, "Check now without WISE_API_TOKEN says the feed isn't on");
    // The Hub's key: two presses at once make one pair; the key shown always comes from the private half
    const hadKey = await db.setting.findMany({ where: { key: { in: ["wise.privateKey", "wise.publicKey"] } } });
    if (!hadKey.length) {
      const press = () => a("/api/finance/bank", { method: "POST", body: JSON.stringify({ action: "key" }) }).then(json);
      const [k1, k2] = await Promise.all([press(), press()]);
      ok(k1.publicKey && k1.publicKey === k2.publicKey, "two presses of Make the key at once give one key");
      await db.setting.update({ where: { key: "wise.publicKey" }, data: { value: publicKey } }); // a stale copy from another pair
      const st = (await json(await a("/api/finance/bank"))).status;
      ok(st.keyChanged && st.publicKey.replace(/\s/g, "") === k1.publicKey.replace(/\s/g, ""), "a public key that doesn't match the private one is spotted, and the right one shown");
      await db.setting.deleteMany({ where: { key: { in: ["wise.privateKey", "wise.publicKey"] } } });
    }
  } finally {
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.inv } } }).catch(() => {});
    await db.bankLine.deleteMany({ where: { id: { in: made.lines } } }).catch(() => {});
    await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.inv } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: made.inv } } }).catch(() => {});
  }
});
