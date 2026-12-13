import { run } from "./lib.mjs";

// Clients list, stage 1 (13 Dec 2026): last and next work, missing details, money for Finance only (owed,
// overdue, this year's and last year's sales), archiving out of the pickers.
export default () => run("clients-list", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), cl = await login(client.email);
  const json = r => r.json().catch(() => ({}));
  const made = { client: [], ci: [], prod: [], job: [] };
  try {
    const S = await import("../lib/clientSummaryCore.ts");
    ok(S.fyStart(new Date("2027-02-10")).toISOString().startsWith("2026-04-01") && S.fyStart(new Date("2026-04-01")).toISOString().startsWith("2026-04-01") && S.fyLabel(new Date("2026-04-01")) === "2026/27", "the financial year starts on 1 April");
    const day = s => new Date(s);
    const w = S.workAround([
      { kind: "production", id: 1, name: "Old", start: day("2026-01-01"), end: null },
      { kind: "job", id: 2, name: "Recent", start: day("2026-11-01"), end: null },
      { kind: "production", id: 3, name: "Later", start: day("2027-05-01"), end: null },
      { kind: "job", id: 4, name: "Soon", start: day("2027-01-10"), end: null },
      { kind: "job", id: 5, name: "Undated", start: null, end: null },
    ], day("2026-12-13"));
    ok(w.last?.name === "Recent" && w.next?.name === "Soon", "latest work is the most recent started; next is the soonest to come");
    ok(S.missingOf({ billingEmail: "x@example.test", address: "1 Road", accountRef: "AB", companyNumber: "01234567" }).length === 0 && S.missingOf({}).join() === "billing email,address,Sage code,company number", "missing details: billing email, address, Sage code, company number");
    ok(S.salesNet({ kind: "credit", netAmount: 50 }) === -50 && S.salesNet({ kind: "invoice", netAmount: 50 }) === 50, "credit notes take away from sales");

    // ── Set up ──
    const tag = Date.now().toString(36).slice(-5);
    const c1 = await db.client.create({ data: { name: `ZZ Example List ${tag}`, type: "other", billingEmail: "a@example.test", address: "1 Road", accountRef: `ZL${tag}`.toUpperCase().slice(0, 8), companyNumber: "01234567" } });
    const c2 = await db.client.create({ data: { name: `ZZ Example Gone ${tag}`, type: "other" } });
    made.client.push(c1.id, c2.id);
    const now = new Date();
    const past = new Date(now.getTime() - 40 * 86400000), future = new Date(now.getTime() + 20 * 86400000);
    const p = await db.production.create({ data: { name: `ZZ Example Show ${tag}`, type: "Other", startDate: future, bdClientId: c1.id } }); made.prod.push(p.id);
    const inv = await db.companyInvoice.create({ data: { type: "sales", kind: "invoice", party: c1.name, clientId: c1.id, number: `ZZL${tag}`, description: "ZZ", issueDate: past, dueDate: new Date(past.getTime() + 14 * 86400000), status: "sent", netAmount: 1000, vatAmount: 200 } });
    const cr = await db.companyInvoice.create({ data: { type: "sales", kind: "credit", party: c1.name, clientId: c1.id, number: `ZZC${tag}`, description: "ZZ", issueDate: past, status: "sent", netAmount: 100, vatAmount: 20 } });
    made.ci.push(inv.id, cr.id);

    // ── The figures ──
    ok((await cl("/api/clients/summary")).status === 403, "client logins can't see the figures");
    let d = await json(await a("/api/clients/summary"));
    const f1 = d.rows?.find(r => r.id === c1.id), f2 = d.rows?.find(r => r.id === c2.id);
    ok(d.finance === true && f1 && f1.next?.name === p.name && f1.missing.length === 0, "Finance see the next show; a fully set-up client is missing nothing");
    ok(f1.owed >= 1200 - 0.01 && f1.overdue >= 1200 - 0.01, "and what they owe, overdue past its due date");
    const inFy = past >= new Date(d.fyStart);
    ok(inFy ? f1.salesThisYear === 900 : f1.salesLastYear === 900, "sales are net of VAT less credit notes, in the right financial year");
    ok(f2 && f2.missing.length === 4 && f2.owed === 0, "a bare client is missing all four details");
    d = await json(await m("/api/clients/summary"));
    const g1 = d.rows?.find(r => r.id === c1.id);
    ok(d.finance === false && g1 && g1.next && g1.owed === undefined && g1.salesThisYear === undefined, "staff without Finance see work and missing details, but no money");

    // ── Archiving ──
    let r = await a(`/api/clients/${c2.id}`, { method: "PUT", body: JSON.stringify({ archived: true }) });
    ok(r.status === 200 && !!(await db.client.findUnique({ where: { id: c2.id } })).archivedAt, "a client can be archived");
    let list = await json(await a("/api/clients"));
    const all = await json(await a("/api/clients?all=1"));
    ok(!list.some(x => x.id === c2.id) && list.some(x => x.id === c1.id) && all.some(x => x.id === c2.id && x.archivedAt), "archived clients leave the pickers but the Clients page still lists them");
    r = await a(`/api/clients/${c2.id}`, { method: "PUT", body: JSON.stringify({ archived: false }) });
    list = await json(await a("/api/clients"));
    ok(r.status === 200 && list.some(x => x.id === c2.id), "and can be brought back");
    const page = await (await a("/clients", { headers: { accept: "text/html" } })).text();
    ok(page.includes(`/bd/clients/${c1.id}`), "the Clients page links each client to their page");
  } catch (e) {
    results.push(`FAIL  clients-list crashed: ${e.message || String(e).slice(0, 300)} ${(e.stack || "").split("\n").slice(0, 4).join(" | ").slice(0, 600)}`);
  } finally {
    await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    await db.production.deleteMany({ where: { id: { in: made.prod } } });
    await db.client.deleteMany({ where: { id: { in: made.client } } });
  }
});
