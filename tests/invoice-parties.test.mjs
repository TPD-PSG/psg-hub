import { run } from "./lib.mjs";

// Finance (6 Dec 2026): sales and purchase invoices linked to a client or supplier record with
// payment terms, "Names to link" for typed names, and searching the lists on the server.
// Made-up clients and suppliers only.
export default () => run("invoice-parties", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, , admin] = users;
  const tag = `Zq${Date.now().toString(36)}`;
  const made = { clientIds: [], supplierIds: [], entityId: null };
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: JSON.stringify(body) });
  try {
    const a = await login(admin.email), c = await login(client.email);
    const cl = await db.client.create({ data: { name: `${tag} Lyric Productions`, billingName: `${tag} Lyric Ltd`, type: "promoter", paymentTermsDays: 14 } });
    const su = await db.supplier.create({ data: { name: `${tag} Stage Steel`, paymentTermsDays: 45 } });
    made.clientIds.push(cl.id); made.supplierIds.push(su.id);
    const ent = await db.entity.create({ data: { name: `${tag} Rentals`, shortName: "ZQR" } });
    made.entityId = ent.id;

    // ── Who it's with, and when it's due ─────────────────────────────────
    let r = await send(a, "/api/invoices", "POST", { type: "sales", party: `  ${tag} lyric LTD `, description: "Fee", netAmount: 1000, vatAmount: 200, issueDate: "2026-12-01", status: "sent", entityId: ent.id });
    const i1 = await json(r);
    ok(r.status === 200 && i1.clientId === cl.id && i1.dueDate?.slice(0, 10) === "2026-12-15", "a typed name matching a client's billing name links to it, and the due date is the issue date plus their 14 days");
    r = await send(a, "/api/invoices", "POST", { type: "sales", party: "", clientId: cl.id, description: "Crew", netAmount: 500, vatAmount: 100, issueDate: "2026-11-01", status: "sent" });
    const i2 = await json(r);
    ok(i2.clientId === cl.id && i2.party === `${tag} Lyric Ltd`, "picking a client fills in its billing name");
    r = await send(a, "/api/invoices", "POST", { type: "sales", party: `${tag} Someone New`, description: "Hire", netAmount: 300, vatAmount: 60, issueDate: "2026-12-01", dueDate: "2026-12-05", status: "paid" });
    const i3 = await json(r);
    ok(i3.clientId === null && i3.dueDate.slice(0, 10) === "2026-12-05", "an unknown name stays as typed, and a typed due date is kept");
    r = await send(a, "/api/invoices", "POST", { type: "sales", party: `${tag} Someone New`, description: "Hire 2", netAmount: 100, issueDate: "2026-12-01" });
    const i3b = await json(r);
    ok(i3b.dueDate.slice(0, 10) === "2026-12-01", "no terms known: due on receipt (12 Dec 2026)");
    r = await send(a, "/api/invoices", "POST", { type: "purchase", party: `${tag} STAGE steel`, description: "Deck", netAmount: 900, vatAmount: 180, issueDate: "2026-12-01", status: "received" });
    const p1 = await json(r);
    ok(p1.supplierId === su.id && p1.dueDate.slice(0, 10) === "2027-01-15", "purchase invoices link to the supplier and use its 45 days");
    ok((await send(a, "/api/invoices", "POST", { type: "sales", party: "x", clientId: 99999999, description: "x" })).status === 400, "a client that doesn't exist is turned down");

    r = await send(a, `/api/invoices/${i1.id}`, "PUT", { dueDate: "" });
    ok((await json(r)).dueDate?.slice(0, 10) === "2026-12-15", "clearing the due date works it out again from the terms");
    r = await send(a, `/api/invoices/${i1.id}`, "PUT", { party: `${tag} Someone New`, clientId: null });
    ok((await json(r)).clientId === null, "retyping who it's with unlinks it");
    await send(a, `/api/invoices/${i1.id}`, "PUT", { clientId: cl.id, party: `${tag} Lyric Productions` });

    // ── Searching ─────────────────────────────────────────────────────────
    const find = async qs => json(await a(`/api/invoices/search?type=sales&${qs}`));
    let d = await find(`q=${tag}`);
    ok(d.total === 4 && d.sums.gross === 2260 && d.sums.unpaid === 1900, "search finds them, with totals and what's still to come in");
    d = await find(`q=${tag}&partyId=${cl.id}`);
    ok(d.total === 2 && d.items.every(i => i.client?.id === cl.id), "filter by client");
    d = await find(`q=${tag}&partyId=none`);
    ok(d.total === 2 && d.items.every(i => i.clientId === null), "…or the ones not linked yet");
    d = await find(`q=${tag}&status=overdue`);
    ok(d.total === 2 && d.items.some(i => i.id === i2.id) && d.items.some(i => i.id === i3b.id), "overdue: unpaid and past its due date (one with no terms was due on receipt)");
    d = await find(`q=${tag}&status=unpaid&entityId=${ent.id}`);
    ok(d.total === 1 && d.items[0].id === i1.id && d.items[0].entity?.shortName === "ZQR", "by company, not paid");
    d = await find(`q=${tag}&from=2026-12-01&to=2026-12-01&sort=biggest`);
    ok(d.total === 3 && d.items[0].netAmount === 1000, "by issue date, biggest first");
    d = await find(`q=${encodeURIComponent("1,000")}`);
    ok(d.items.some(i => i.id === i1.id), "search by amount");
    ok((await json(await a(`/api/invoices/search?type=purchase&q=${tag}`))).total === 1, "purchase invoices are searched apart");
    ok((await c(`/api/invoices/search?type=sales&q=${tag}`)).status === 403, "clients can't search Finance's invoices");

    // ── Names to link ─────────────────────────────────────────────────────
    let pr = await json(await a("/api/finance/parties?type=sales"));
    const loose = pr.unlinked?.find(u => u.party === `${tag} Someone New`);
    ok(pr.parties?.some(p => p.id === cl.id && p.termsDays === 14) && loose?.count === 2 && loose.total === 460, "the picker lists clients with terms; unlinked names are grouped with a count and total");
    ok((await c("/api/finance/parties?type=sales")).status === 403, "clients can't see it");
    r = await send(a, "/api/finance/parties/link", "POST", { type: "sales", party: `${tag} someone new`, create: true, termsDays: 7 });
    const link = await json(r);
    if (link.id) made.clientIds.push(link.id);
    const nc = link.id ? await db.client.findUnique({ where: { id: link.id } }) : null;
    ok(r.status === 200 && link.linked === 2 && nc?.paymentTermsDays === 7, "adding a name as a new client links every invoice under it");
    ok((await send(a, "/api/finance/parties/link", "POST", { type: "sales", party: "x", id: 99999999 })).status === 400, "linking to a client that doesn't exist is turned down");

    // ── Terms ─────────────────────────────────────────────────────────────
    ok((await send(a, "/api/finance/parties/terms", "PATCH", { type: "purchase", id: su.id, termsDays: 60 })).status === 200 && (await db.supplier.findUnique({ where: { id: su.id } })).paymentTermsDays === 60, "Finance can change a supplier's terms");
    ok((await send(a, "/api/finance/parties/terms", "PATCH", { type: "purchase", id: su.id, termsDays: 999 })).status === 400, "terms are 0 to 365 days");
    r = await send(a, `/api/suppliers/${su.id}`, "PUT", { name: su.name, category: "other", paymentTermsDays: "21" });
    ok((await json(r)).paymentTermsDays === 21, "terms can be set on the Suppliers page");
    r = await send(a, `/api/clients/${cl.id}`, "PUT", { paymentTermsDays: "" });
    ok(r.status === 200 && (await db.client.findUnique({ where: { id: cl.id } })).paymentTermsDays === null, "…and on the client (blank = the usual 30)");
    d = await json(await a(`/api/clients/${cl.id}`));
    ok(d.invoices?.length === 2, "the client's page shows its linked invoices");
  } finally {
    await db.companyInvoice.deleteMany({ where: { OR: [{ party: { contains: tag } }, { clientId: { in: made.clientIds } }, { supplierId: { in: made.supplierIds } }] } });
    if (made.clientIds.length) await db.client.deleteMany({ where: { id: { in: made.clientIds } } });
    if (made.supplierIds.length) await db.supplier.deleteMany({ where: { id: { in: made.supplierIds } } });
    if (made.entityId) await db.entity.delete({ where: { id: made.entityId } }).catch(() => null);
    ok((await db.companyInvoice.count({ where: { party: { contains: tag } } })) === 0 && (await db.client.count({ where: { name: { contains: tag } } })) === 0, "test records cleaned up");
  }
});
