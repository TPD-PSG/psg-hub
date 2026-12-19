import crypto from "crypto";
import { run } from "./lib.mjs";

// TWS builds invoiced through Finance (12 Dec 2026, Toby): staged (from the quote's terms), upfront or after.
// Workshop managers set the payments and flag them all at once, once Confirmation is done; Finance see them
// on Finance › Invoices › TWS, make the drafts (one line each: build number, name, payment) in TWS's company,
// and numbering one ticks it off. A build billed after prompts its managers once Delivery is done. Own
// made-up company, client and builds (ZZ names), removed at the end.
export default () => run("tws-billing", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const a = await login(users[3].email); // admin: a workshop manager
  const m = await login(users[2].email); // member: no money, not a manager
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, client: null, jobs: [], invoices: [] };
  try {
    const ent = await db.entity.create({ data: { name: `ZZ Workshop ${tag}`, slug: `zz-ws-${tag}`, hasSpace: true, spaceKind: "workshop", sageBook: "tws" } });
    made.entity = ent.id;
    await db.companyProfile.create({ data: { entityId: ent.id, legalName: `ZZ Example Workshop Ltd ${tag}`, companyNumber: "00000000", tradingAddress: "1 ZZ Example Street\nZZ Town" } });
    const client = await db.client.create({ data: { name: `ZZ Example Build Client ${tag}`, type: "producer" } });
    made.client = client.id;
    const build = async (title, extra = {}) => {
      const j = await db.job.create({ data: { number: `ZZ-J-${tag}-${made.jobs.length}`, title, jobType: "workshop", entityId: ent.id, clientId: client.id, stage: "quote", ...extra } });
      made.jobs.push(j.id);
      return j;
    };
    const B = id => `/api/jobs/${id}/billing`;

    // Staged, from the quote's terms
    const j1 = await build(`ZZ Build Staged ${tag}`);
    await db.quote.create({ data: { number: `ZZ-Q-${tag}`, title: "ZZ", status: "accepted", decidedAt: new Date(), jobId: j1.id, entityId: ent.id, clientId: client.id, vatRate: 20, paymentTerms: "50 / 30 / 20", customerPo: `ZZPO-${tag}`, lines: { create: [{ description: "ZZ Set", quantity: 1, unitCost: 4000, unitPrice: 10000 }] } } });
    let r = await send(m, B(j1.id), "GET");
    ok(r.status === 403, "someone without money access or workshop management can't see a build's invoicing");
    let v = await json(await send(a, B(j1.id), "GET"));
    ok(v.price === 10000 && v.billing === "staged" && v.suggested?.length === 3 && v.suggested.map(s => s.amount).join() === "5000,3000,2000", "staged by default, suggested from the quote's 50 / 30 / 20");
    const pays = v.suggested.map((s, i) => ({ ...s, dueDate: ["2027-01-15", "2027-02-15", "2027-03-15"][i] }));
    r = await send(a, B(j1.id), "PUT", { billing: "staged", payments: pays });
    v = await json(r);
    ok(r.ok && v.payments.length === 3 && v.total === 10000, "a workshop manager saves the three stage payments with their dates");
    r = await send(a, B(j1.id), "POST");
    ok(r.status === 400 && /Confirmation/.test((await json(r)).error ?? ""), "it can't be flagged before Confirmation is done");
    await db.jobStage.create({ data: { jobId: j1.id, stage: "confirmation", status: "done", completedAt: new Date() } });
    r = await send(a, B(j1.id), "PUT", { billing: "staged", payments: [{ ...pays[0], amount: 4000 }, pays[1], pays[2]] });
    r = await send(a, B(j1.id), "POST");
    ok(r.status === 400 && /add up/.test((await json(r)).error ?? ""), "payments that don't add up to the price can't be flagged");
    v = await json(await send(a, B(j1.id), "PUT", { billing: "staged", payments: pays.map((p, i) => ({ ...p, id: v.payments?.[i]?.id })) }));
    r = await send(a, B(j1.id), "POST");
    v = await json(r);
    let flags = await db.financeFlag.findMany({ where: { jobId: j1.id }, orderBy: { id: "asc" }, include: { jobPayment: true } });
    ok(r.ok && v.flagged && flags.length === 3 && flags.every(f => f.kind === "tws_invoice" && f.status === "open" && f.entityId === ent.id), "Flag to invoice sends all three to Finance at once, in the workshop's company");
    ok(flags.map(f => f.dueDate?.toISOString().slice(0, 10)).join() === "2027-01-15,2027-02-15,2027-03-15" && Math.abs(flags[0].vatAmount - 1000) < 0.005, "each with its own due date and VAT");
    ok(!flags.some(f => f.salesInvoiceId), "flagging makes no invoice by itself");
    ok(!(await send(m, B(j1.id), "POST")).ok, "only workshop managers flag");

    // Finance › TWS
    const list = await json(await send(a, "/api/finance/rentals-flags?tws=1", "GET"));
    const rentals = await json(await send(a, "/api/finance/rentals-flags", "GET"));
    ok(Array.isArray(list) && list.filter(f => f.job?.id === j1.id).length === 3 && !rentals.some(f => f.kind === "tws_invoice"), "they're on Finance's TWS tab, not Rentals & Crew");
    for (const f of flags) await send(a, `/api/finance/rentals-flags/${f.id}`, "PATCH", { draft: true });
    flags = await db.financeFlag.findMany({ where: { jobId: j1.id }, orderBy: { id: "asc" }, include: { salesInvoice: { include: { lines: true } } } });
    made.invoices.push(...flags.map(f => f.salesInvoiceId).filter(Boolean));
    const inv = flags[0].salesInvoice;
    ok(flags.every(f => f.salesInvoice?.status === "draft" && !f.salesInvoice.number), "Finance make the three drafts");
    ok(inv?.entityId === ent.id && inv.clientId === client.id && inv.reference === `ZZPO-${tag}` && inv.dueDate?.toISOString().slice(0, 10) === "2027-01-15", "in the workshop's company, for the client, their PO as the Order No, due on the stage's date");
    ok(inv?.lines.length === 1 && inv.lines[0].description === `${j1.number}\nZZ Build Staged ${tag}\nStage payment 1 of 3 (50%)` && inv.lines[0].unitPrice === 5000 && inv.lines[0].vatRate === 20, "one line: the build number, its name and which payment");
    const pdf = await json(await send(a, `/api/invoices/${inv.id}/pdf`, "GET"));
    ok(pdf?.from?.own === true && pdf.from.name === `ZZ Example Workshop Ltd ${tag}` && pdf.from.companyNumber === "00000000" && pdf.footer === "", "it prints on the workshop's own invoice: its name and company number, not PSG's");
    // 19 Dec 2026: with no legal name or VAT number on its profile it still prints as the workshop, never as PSG
    const prof = await db.companyProfile.findUnique({ where: { entityId: ent.id } });
    await db.companyProfile.update({ where: { entityId: ent.id }, data: { legalName: null, vatNumber: null } });
    const bare = await json(await send(a, `/api/invoices/${inv.id}/pdf`, "GET"));
    await db.companyProfile.update({ where: { entityId: ent.id }, data: { legalName: prof.legalName, vatNumber: prof.vatNumber } });
    ok(bare?.from?.own === true && bare.from.name === ent.name && !/production solutions/i.test(bare.from.name) && bare.from.vatNumber === null && bare.footer === "", "with its profile half filled in it still prints as the workshop, and never borrows PSG's VAT number");
    r = await send(a, B(j1.id), "PUT", { billing: "staged", payments: v.payments.map((p, i) => ({ id: p.id, label: p.label, amount: p.amount, dueDate: i === 2 ? "2027-04-01" : p.dueDate })) });
    const moved = await db.financeFlag.findFirst({ where: { jobId: j1.id }, orderBy: { id: "desc" }, include: { salesInvoice: true } });
    ok(r.ok && moved?.dueDate?.toISOString().slice(0, 10) === "2027-04-01" && moved.salesInvoice?.dueDate?.toISOString().slice(0, 10) === "2027-04-01", "a manager moving a date updates the flag and its draft");

    // Upfront, with a VAT-registered-looking price from the job's agreed price
    const j2 = await build(`ZZ Build Upfront ${tag}`, { price: 2400 });
    await db.jobStage.create({ data: { jobId: j2.id, stage: "confirmation", status: "done", completedAt: new Date() } });
    v = await json(await send(a, B(j2.id), "PUT", { billing: "upfront", payments: [{ label: "Full payment, in advance", amount: 2400, dueDate: null }] }));
    r = await send(a, B(j2.id), "POST");
    ok(r.ok && (await db.financeFlag.count({ where: { jobId: j2.id } })) === 1, "fully upfront: one invoice, flagged with no date needed");
    r = await send(a, B(j2.id), "DELETE");
    ok(r.ok && (await db.financeFlag.count({ where: { jobId: j2.id } })) === 0, "a manager can take an unfinished flag back");

    // Billed after: the managers are told once Delivery is done
    const j3 = await build(`ZZ Build After ${tag}`, { price: 1500, billing: "after" });
    const before = await db.notification.count({ where: { title: { contains: j3.number } } });
    await db.jobStage.create({ data: { jobId: j3.id, stage: "delivery", status: "open" } });
    r = await send(a, `/api/jobs/${j3.id}/stages`, "POST", { stage: "delivery", action: "complete" });
    const first = await db.notification.count({ where: { title: { contains: j3.number } } });
    await send(a, `/api/jobs/${j3.id}/stages`, "POST", { stage: "delivery", action: "reopen" });
    await send(a, `/api/jobs/${j3.id}/stages`, "POST", { stage: "delivery", action: "complete" });
    const after = await db.notification.count({ where: { title: { contains: j3.number } } });
    ok(r.ok && after > before && after === first && (await db.job.findUnique({ where: { id: j3.id } })).afterBillPrompted,
      "billed after: managers are told to flag it once Delivery is done (once)");
  } finally {
    const flags = await db.financeFlag.findMany({ where: { jobId: { in: made.jobs } }, select: { salesInvoiceId: true } });
    await db.financeFlag.deleteMany({ where: { jobId: { in: made.jobs } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: [...new Set([...flags.map(f => f.salesInvoiceId).filter(Boolean), ...made.invoices])] } } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { contains: `ZZ-J-${tag}` } } }).catch(() => {});
    await db.quote.deleteMany({ where: { jobId: { in: made.jobs } } }).catch(() => {});
    await db.job.deleteMany({ where: { id: { in: made.jobs } } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client } }).catch(() => {});
  }
});
