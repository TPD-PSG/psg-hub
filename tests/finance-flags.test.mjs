import { run } from "./lib.mjs";

// Finance flags (3 Dec 2026): Rentals & Crew don't do the finance. They flag a hire ready to
// invoice, each booked person ready to pay and each sub-hire cost ready to pay; Finance sees them
// in Finance → Rentals & Crew, does them in Sage and ticks them off with the reference.
export default () => run("finance-flags", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const m = await login(member.email), f = await login(free.email), a = await login(admin.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const PARTY = "Flag Test Client (test)";
  let entity = null;
  const crewIds = [];
  try {
    entity = await db.entity.create({ data: { name: "Finance flags co", shortName: "FF", slug: "finance-flags", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/finance-flags/rentals";
    const mega = await json(await send(m, `${S}/products`, "POST", { name: "Flag light", category: "Lighting", dayRate: 100, count: 4 }));
    let hire = await json(await send(m, `${S}/hires`, "POST", { title: "Flag gala", clientName: PARTY, clientEmail: "accounts@example.test", outDate: "2099-07-01", returnDate: "2099-07-02", paymentTerms: "30 days", customerPo: "PO-55", lines: [{ productId: mega.id, quantity: 2 }] }));
    const F = `/api/rentals/hires/${hire.id}/flags`;

    // ── Ready to invoice ─────────────────────────────────────────────────────
    ok((await send(m, F, "POST", { kind: "invoice" })).status === 400, "a quote can't be flagged to invoice until it's confirmed");
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" });
    ok((await send(f, F, "POST", { kind: "invoice" })).status === 403, "a freelancer can't flag anything");
    ok((await send(m, `/api/rentals/hires/${hire.id}/invoice`, "POST")).status === 404, "the old Raise invoice route is gone (flagging makes the draft instead)");
    const before = await db.companyInvoice.count();
    const [r1, r2] = await Promise.all([send(m, F, "POST", { kind: "invoice" }), send(m, F, "POST", { kind: "invoice" })]);
    const inv = await json(r1.status === 201 ? r1 : r2);
    ok([r1.status, r2.status].sort().join() === "200,201" && (await db.financeFlag.count({ where: { hireId: hire.id, kind: "invoice" } })) === 1, "two clicks at once make one flag");
    // 2 × £100 × 2 days = £400 + 20% VAT
    ok(inv.party === PARTY && inv.netAmount === 400 && inv.vatAmount === 80 && inv.status === "open" && /PO-55/.test(inv.details) && /accounts@example\.test/.test(inv.details), "the flag carries the client, the hire's total, VAT and the PO");
    ok(inv.dueDate && Math.round((new Date(inv.dueDate) - new Date(inv.flaggedAt.slice(0, 10))) / 86400000) === 30, "it's due on the payment terms");
    ok((await db.companyInvoice.count({ where: { financeFlag: { hireId: hire.id } } })) === 1, "the flag makes one draft sales invoice in the Hub (12 Dec 2026)"); void before;
    hire = await json(await m(`/api/rentals/hires/${hire.id}`));
    ok(hire.financeFlags.length === 1 && hire.financeFlags[0].id === inv.id && hire.financeFlags[0].status === "open", "the hire shows its flag");
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { charges: [{ description: "Delivery", quantity: 1, unitPrice: 50 }] });
    const up = await send(m, F, "POST", { kind: "invoice" });
    ok(up.status === 200 && (await json(up)).netAmount === 450, "flagging again brings an open flag up to date");

    // ── Finance's side ───────────────────────────────────────────────────────
    ok((await m("/api/finance/rentals-flags")).status === 403, "someone without Finance can't see the flags");
    let list = await json(await a("/api/finance/rentals-flags"));
    let mine = list.find(x => x.id === inv.id);
    ok(mine && mine.hire.number === hire.number && mine.entity.slug === "finance-flags", "Finance sees the flag, with its hire and space");
    let r = await send(a, `/api/finance/rentals-flags/${inv.id}`, "PATCH", { status: "done", reference: "SI-1042" });
    let done = await json(r);
    ok(r.status === 200 && done.status === "done" && done.reference === "SI-1042" && done.doneBy?.name && done.doneAt, "Finance ticks it off with the Sage reference");
    ok((await send(m, F, "POST", { kind: "invoice" })).status === 409, "once Finance has done it, the hire can't change it");
    ok((await send(m, `${F}?flag=${inv.id}`, "DELETE")).status === 409, "…or withdraw it");
    hire = await json(await m(`/api/rentals/hires/${hire.id}`));
    ok(hire.financeFlags[0].status === "done" && hire.financeFlags[0].reference === "SI-1042", "the rentals team sees it's been invoiced");
    ok((await send(a, `/api/finance/rentals-flags/${inv.id}`, "PATCH", { status: "maybe" })).status === 400, "a flag is open or done");

    // ── Crew ready to pay, per person ────────────────────────────────────────
    const job = await json(await send(m, "/api/crew-jobs", "POST", { hireId: hire.id, role: "Flag tech", date: "2099-07-01", places: 2, payRate: 25, payUnit: "hour", hours: 10, chargeRate: 300 }));
    const c1 = await db.crew.create({ data: { name: "Flag Crew One", discipline: "Lighting" } }), c2 = await db.crew.create({ data: { name: "Flag Crew Two", discipline: "Lighting" } });
    crewIds.push(c1.id, c2.id);
    const o1 = await db.crewOffer.create({ data: { jobId: job.id, crewId: c1.id, token: `ff-${Date.now()}-1`, status: "booked" } });
    const o2 = await db.crewOffer.create({ data: { jobId: job.id, crewId: c2.id, token: `ff-${Date.now()}-2`, status: "available" } });
    ok((await send(m, F, "POST", { kind: "crew_pay", offerId: o2.id })).status === 400, "only someone booked can be flagged to pay");
    r = await send(m, F, "POST", { kind: "crew_pay", offerId: o1.id });
    const pay = await json(r);
    ok(r.status === 201 && pay.party === "Flag Crew One" && pay.netAmount === 250 && pay.vatAmount === 0 && pay.crewOfferId === o1.id, "each booked person is flagged on their own, for their pay (£25 an hour × 10)");
    const jobs = await json(await m(`/api/crew-jobs?hireId=${hire.id}`));
    ok(jobs.jobs[0].offers.find(o => o.id === o1.id)?.financeFlag?.id === pay.id, "the crew list shows who's been flagged");
    await send(m, `/api/crew-offers/${o1.id}`, "PATCH", { action: "release", tell: false });
    ok(!(await db.financeFlag.findUnique({ where: { id: pay.id } })), "releasing someone withdraws their open pay flag");
    const other = await db.rentalHire.create({ data: { entityId: entity.id, number: `FF-${Date.now()}`, title: "Other", outDate: new Date("2099-07-01"), returnDate: new Date("2099-07-02") } });
    await db.crewOffer.update({ where: { id: o2.id }, data: { status: "booked" } });
    ok((await send(m, `/api/rentals/hires/${other.id}/flags`, "POST", { kind: "crew_pay", offerId: o2.id })).status === 404, "a person can't be flagged from another hire");

    // ── Sub-hire ready to pay ────────────────────────────────────────────────
    const sub = await json(await send(m, `/api/rentals/hires/${hire.id}/subhires`, "POST", { productId: mega.id, quantity: 1 }));
    ok((await send(m, F, "POST", { kind: "subhire", subHireId: sub.id })).status === 400, "a sub-hire needs a supplier and a cost first");
    await send(m, `/api/rentals/subhires/${sub.id}`, "PATCH", { supplierName: "Flag Hire Ltd", cost: 120 });
    r = await send(m, F, "POST", { kind: "subhire", subHireId: sub.id });
    const sh = await json(r);
    ok(r.status === 201 && sh.party === "Flag Hire Ltd" && sh.netAmount === 120 && sh.subHireId === sub.id, "a sub-hire's cost is flagged to pay its supplier");
    ok((await send(m, `${F}?flag=${sh.id}`, "DELETE")).status === 200 && !(await db.financeFlag.findUnique({ where: { id: sh.id } })), "an open flag can be withdrawn");
    await send(m, F, "POST", { kind: "subhire", subHireId: sub.id });
    await send(m, `/api/rentals/subhires/${sub.id}`, "DELETE");
    ok((await db.financeFlag.count({ where: { key: `subhire:${sub.id}` } })) === 0, "removing the sub-hire withdraws its open flag");

    // ── Notifications: everyone with Finance ─────────────────────────────────
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: false }) } });
    await db.crewOffer.update({ where: { id: o1.id }, data: { status: "booked" } });
    await send(m, F, "POST", { kind: "crew_pay", offerId: o1.id });
    await new Promise(res => setTimeout(res, 300));
    const note = await db.notification.findFirst({ where: { userId: member.id, kind: "finance_flag" }, orderBy: { id: "desc" } });
    ok(note && /Flag Crew One/.test(note.title) && note.link === "/finance?tab=rentals", "people with Finance are told when something's flagged");
    ok((await db.notification.count({ where: { userId: free.id, kind: "finance_flag" } })) === 0, "people without Finance aren't");
    const m2 = await login(member.email); // the new module is in a fresh sign-in
    list = await json(await m2("/api/finance/rentals-flags"));
    ok(list.some(x => x.party === "Flag Crew One"), "once they have Finance, they see the flags");

    // ── Keeping the record ───────────────────────────────────────────────────
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "cancelled" });
    ok((await db.financeFlag.count({ where: { hireId: hire.id, status: "open" } })) === 0 && (await db.financeFlag.count({ where: { hireId: hire.id, status: "done" } })) === 1, "cancelling a hire withdraws its open flags; done ones stay");
    ok((await send(m, `/api/rentals/hires/${hire.id}`, "DELETE")).status === 400, "a hire with something Finance has done stays on record");
    const page = (await (await a("/finance?tab=rentals")).text()).replace(/<!-- -->/g, "");
    ok(page.includes("Rentals &amp; Crew") || page.includes("Rentals & Crew"), "Finance has a Rentals & Crew tab");
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions"], allProductions: false }) } }).catch(() => {});
    await db.notification.deleteMany({ where: { kind: "finance_flag", OR: [{ title: { contains: "Flag Crew" } }, { title: { contains: "Flag Test Client" } }, { title: { contains: "Flag Hire Ltd" } }] } });
    if (entity) { await db.rentalHire.deleteMany({ where: { entityId: entity.id } }); await db.entity.delete({ where: { id: entity.id } }).catch(() => {}); }
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
  }
});
