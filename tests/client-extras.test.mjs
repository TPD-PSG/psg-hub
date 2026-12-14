import { run } from "./lib.mjs";

// Clients extras (13 Dec 2026): a billing contact with several emails (invoices go to them too), a credit
// limit Finance set with a warning for everyone, and the client list as a CSV.
export default () => run("client-extras", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const was = (await db.user.findUnique({ where: { email: member.email }, select: { permissions: true } })).permissions;
  await db.user.update({ where: { email: member.email }, data: { permissions: JSON.stringify({ modules: ["productions", "bd"], allProductions: false }) } });
  const a = await login(admin.email), m = await login(member.email), cl = await login(client.email);
  const json = r => r.json().catch(() => ({}));
  const made = { client: [], ci: [] };
  try {
    const L = await import("../lib/clients.ts");
    ok(L.billingTo("accounts@example.test", [{ billing: true, email: "sam@example.test, Accounts@example.test" }]) === "accounts@example.test, sam@example.test", "invoices go to the billing email and the billing contact, no repeats");
    ok(L.billingTo(null, [{ billing: false, email: "x@example.test" }]) === null, "a contact who isn't the billing contact isn't added");
    ok(L.billingTo("accounts@example.test", [{ billing: true, email: "sam@example.test" }, { billing: false, email: "no@example.test" }, { billing: true, email: "jo@example.test" }]) === "accounts@example.test, sam@example.test, jo@example.test", "several billing contacts: invoices go to all of them");

    const tag = Date.now().toString(36).slice(-5);
    const c = await db.client.create({ data: { name: `ZZ Example Extras ${tag}`, type: "other", billingEmail: "accounts@example.test" } });
    made.client.push(c.id);

    // ── Contacts ──
    let r = await m(`/api/clients/${c.id}/contacts`, { method: "POST", body: JSON.stringify({ name: "ZZ Example Sam", email: "sam@example.test; sam.b@example.test", billing: true }) });
    const sam = await json(r);
    ok(r.status === 201 && sam.email === "sam@example.test, sam.b@example.test" && sam.billing === true, "a contact can have several emails and be the billing contact");
    r = await m(`/api/clients/${c.id}/contacts`, { method: "POST", body: JSON.stringify({ name: "ZZ Example Jo", email: "jo@example.test", billing: true }) });
    const jo = await json(r);
    const samNow = await db.contact.findUnique({ where: { id: sam.id } });
    ok(jo.billing === true && samNow.billing === true, "several billing contacts: ticking another keeps the first");
    r = await m(`/api/clients/${c.id}/contacts/${jo.id}`, { method: "PUT", body: JSON.stringify({ role: "Finance", billing: false }) });
    ok(r.status === 200 && (await json(r)).role === "Finance", "a contact can be edited");
    await m(`/api/clients/${c.id}/contacts/${sam.id}`, { method: "PUT", body: JSON.stringify({ billing: true }) });
    ok((await m(`/api/clients/${c.id}/contacts`, { method: "POST", body: JSON.stringify({ name: " " }) })).status === 400, "a contact needs a name");
    const inv = await db.companyInvoice.create({ data: { type: "sales", kind: "invoice", status: "draft", number: `ZZX${tag}`, party: c.name, description: "ZZ", clientId: c.id, netAmount: 1000, vatAmount: 200, issueDate: new Date(), dueDate: new Date(Date.now() + 30 * 86400000) } });
    made.ci.push(inv.id);
    const send = await json(await a(`/api/invoices/${inv.id}/send`));
    ok(send.to === "accounts@example.test, sam@example.test, sam.b@example.test", "sending an invoice fills in the billing contact's emails too");
    await m(`/api/clients/${c.id}/contacts/${jo.id}`, { method: "PUT", body: JSON.stringify({ billing: true }) });
    const send2 = await json(await a(`/api/invoices/${inv.id}/send`));
    ok(send2.to === "accounts@example.test, sam@example.test, sam.b@example.test, jo@example.test", "with two billing contacts, sending an invoice fills in both");
    await m(`/api/clients/${c.id}/contacts/${jo.id}`, { method: "PUT", body: JSON.stringify({ billing: false }) });

    // ── Credit limit ──
    await db.companyInvoice.update({ where: { id: inv.id }, data: { status: "sent" } });
    await m(`/api/clients/${c.id}`, { method: "PUT", body: JSON.stringify({ creditLimit: 100 }) });
    ok((await db.client.findUnique({ where: { id: c.id } })).creditLimit === null, "staff without Finance can't set a credit limit");
    ok((await a(`/api/clients/${c.id}`, { method: "PUT", body: JSON.stringify({ creditLimit: -5 }) })).status === 400, "a negative limit is refused");
    await a(`/api/clients/${c.id}`, { method: "PUT", body: JSON.stringify({ creditLimit: 500 }) });
    ok((await db.client.findUnique({ where: { id: c.id } })).creditLimit === 500, "Finance (admin) set the credit limit");
    let cr = await json(await a(`/api/clients/${c.id}/credit`));
    ok(cr.over === true && cr.owed === 1200 && cr.creditLimit === 500, "owing £1,200 against £500 is over the limit, with the figures for Finance");
    cr = await json(await m(`/api/clients/${c.id}/credit`));
    ok(cr.over === true && cr.owed === undefined && cr.creditLimit === undefined, "staff without Finance see the warning but not the figures");
    ok((await cl(`/api/clients/${c.id}/credit`)).status === 403, "client logins can't ask");
    const sm = await json(await m("/api/clients/summary"));
    const row = sm.rows?.find(x => x.id === c.id);
    ok(row?.overLimit === true && row.creditLimit === undefined && row.owed === undefined, "the Clients list flags them for everyone, money for Finance only");
    const md = await json(await m(`/api/clients/${c.id}`));
    ok(md.credit?.over === true && md.credit.limit === undefined && md.creditLimit === undefined, "the client page warns staff without Finance, without the limit");
    const list = await json(await m("/api/clients"));
    ok(list.find(x => x.id === c.id)?.creditLimit === undefined, "the client list doesn't show staff the limit");
    await a(`/api/clients/${c.id}`, { method: "PUT", body: JSON.stringify({ creditLimit: 5000 }) });
    ok((await json(await a(`/api/clients/${c.id}/credit`))).over === false, "under the limit, no warning");

    // ── CSV ──
    r = await a("/api/clients/export");
    let csv = await r.text();
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").includes("text/csv") && csv.includes("Credit limit") && csv.includes(c.name) && csv.includes("ZZ Example Sam"), "Finance download the client list with the money columns and billing contact");
    csv = await (await m("/api/clients/export")).text();
    ok(csv.includes(c.name) && !csv.includes("Credit limit") && !csv.includes("Owes"), "staff without Finance get it without the money");
    await db.client.update({ where: { id: c.id }, data: { archivedAt: new Date() } });
    ok(!(await (await a("/api/clients/export")).text()).includes(c.name) && (await (await a("/api/clients/export?archived=1")).text()).includes(c.name), "archived clients only with ?archived=1");
  } catch (e) {
    results.push(`FAIL  client-extras crashed: ${e.message || String(e).slice(0, 300)}`);
  } finally {
    await db.user.update({ where: { email: member.email }, data: { permissions: was } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    await db.contact.deleteMany({ where: { clientId: { in: made.client } } });
    await db.client.deleteMany({ where: { id: { in: made.client } } });
  }
});
