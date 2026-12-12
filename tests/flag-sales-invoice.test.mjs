import crypto from "crypto";
import { run } from "./lib.mjs";

// A hire or crew job flagged ready to invoice: Finance make its draft sales invoice from Rentals & Crew
// (12 Dec 2026, Toby). Not broken down: one line for the job (number, then name) and one for its crew expenses (number, name, "Crew
// expenses"). Flagging never makes one; flagging again updates one Finance made; withdrawing drops it; giving it a number marks the flag
// invoiced; a fees invoice paid in full marks the fees paid. Own made-up company, clients, crew and jobs
// (ZZ names), removed at the end.
export default () => run("flag-sales-invoice", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3];
  const a = await login(admin.email);
  const json = r => r.json().catch(() => ({}));
  const send = (url, method, body) => a(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, clients: [], crew: null, invoices: [] };
  try {
    const ent = await db.entity.create({ data: { name: `ZZ Inv co ${tag}`, slug: `zz-inv-${tag}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = ent.id;
    const onAcct = await db.client.create({ data: { name: `ZZ Example On Account ${tag}`, type: "promoter", creditTerms: "account" } });
    const payFirst = await db.client.create({ data: { name: `ZZ Example Pay First ${tag}`, type: "promoter" } });
    made.clients.push(onAcct.id, payFirst.id);
    const crew = await db.crew.create({ data: { name: `ZZ Example Inv Person ${tag}`, discipline: "ZZ Rigger", workerType: "crew" } });
    made.crew = crew.id;
    const S = `/api/spaces/${ent.slug}/rentals`;
    const line = (date, people, price) => ({ crewRole: "ZZ Stage crew", crewPeople: people, crewDays: 1, crewDate: date, crewStart: "08:00", crewEnd: "18:00", crewDayUnits: 1, unitPrice: price });
    const job = async (client, title, extra = {}) => json(await send(`${S}/hires`, "POST", { title, kind: "crew", clientId: client.id, clientName: client.name, outDate: "2026-11-01", returnDate: "2026-11-01", charges: [line("2026-11-01", 2, 250)], ...extra }));
    const expenses = async hire => {
      await db.crewExpense.create({ data: { crewId: crew.id, hireId: hire.id, kind: "other", description: "ZZ Parking", amount: 100, status: "approved", source: "staff" } });
      return send("/api/crew-expenses/recharge", "POST", { project: hire.number });
    };
    const flagOf = async (hireId, kind) => db.financeFlag.findFirst({ where: { hireId, kind }, include: { salesInvoice: { include: { lines: { orderBy: { sortOrder: "asc" } } } } } });

    // On account: job line + crew expenses line, both with the job number and name
    const j1 = await job(onAcct, `ZZ Inv York ${tag}`, { customerPo: `ZZPO-${tag}` });
    await send(`/api/rentals/hires/${j1.id}`, "PATCH", { status: "confirmed" });
    ok((await expenses(j1)).ok, "the job's crew expenses go on its bill");
    let r = await send(`/api/rentals/hires/${j1.id}/flags`, "POST", { kind: "invoice" });
    let f = await flagOf(j1.id, "invoice");
    ok(r.status === 201 && f && !f.salesInvoiceId, "flagging it ready to invoice doesn't make an invoice by itself");
    const psg = await db.entity.findFirst({ where: { name: { startsWith: "Production Solutions" } }, select: { id: true }, orderBy: { id: "asc" } });
    const mk = id => send(`/api/finance/rentals-flags/${id}`, "PATCH", { draft: true });
    r = await mk(f.id);
    f = await flagOf(j1.id, "invoice");
    const inv = f?.salesInvoice;
    if (inv) made.invoices.push(inv.id);
    const head = `${j1.number}\nZZ Inv York ${tag}`;
    ok(r.ok && inv?.type === "sales" && inv.status === "draft" && !inv.number, "Finance press Make the draft sales invoice: a draft in Sales");
    ok(inv?.lines.length === 2 && inv.lines[0].description === head && inv.lines[0].unitPrice === 500 && inv.lines[1].description === `${head}\nCrew expenses` && inv.lines[1].unitPrice === 102.5,
      "two lines: the job (number, name, £500) and its crew expenses (number, name, Crew expenses, £102.50)");
    const mail = inv ? await json(await a(`/api/invoices/${inv.id}/send`)) : null;
    ok(mail?.sheets?.length === 1 && mail.sheets[0].project === j1.number && mail.sheets[0].items.some(x => x.description === "ZZ Parking"), "emailing it brings the job's crew expenses sheet to attach");
    ok(inv?.lines[0].nominalCode === "4008" && inv.lines[1].nominalCode === "4906", "Sage codes: the job's fees to 4008 Production Staffing (not all crew), its expenses to 4906 Rechargable Expenses");
    ok(inv && Math.abs(inv.netAmount - f.netAmount) < 0.005 && inv.clientId === onAcct.id && inv.party === onAcct.name && inv.entityId === (psg?.id ?? ent.id), `it adds up to the flag, for the client, under Production Solutions Group (PSG's bank account)`);
    ok(inv?.reference === `ZZPO-${tag}`, "Order No is the client's PO");

    // Flagged again after a change: the draft follows
    await send(`/api/rentals/hires/${j1.id}`, "PATCH", { charges: [line("2026-11-01", 3, 250)] });
    await send(`/api/rentals/hires/${j1.id}/flags`, "POST", { kind: "invoice" });
    f = await flagOf(j1.id, "invoice");
    ok(f.salesInvoice?.id === inv?.id && f.salesInvoice.lines[0].unitPrice > 500 && Math.abs(f.salesInvoice.netAmount - f.netAmount) < 0.005, "flagging again brings the same draft up to date");
    ok((await db.companyInvoice.count({ where: { financeFlag: { hireId: j1.id } } })) === 1, "…still only one invoice");

    // Withdrawn: the draft goes; flagged again: a new one
    r = await a(`/api/rentals/hires/${j1.id}/flags?flag=${f.id}`, { method: "DELETE" });
    ok(r.ok && !(await db.companyInvoice.findUnique({ where: { id: inv.id } })), "withdrawing the flag removes its draft");
    await send(`/api/rentals/hires/${j1.id}/flags`, "POST", { kind: "invoice" });
    f = await flagOf(j1.id, "invoice");
    ok(!f.salesInvoiceId, "flagged again: no draft until Finance make one");
    await mk(f.id);
    f = await flagOf(j1.id, "invoice");
    if (f?.salesInvoiceId) made.invoices.push(f.salesInvoiceId);
    ok((await mk(f.id)).ok && (await db.companyInvoice.count({ where: { financeFlag: { hireId: j1.id } } })) === 1, "pressing it twice still makes one");

    // Given a number in the Hub: the flag is invoiced with that number
    r = await send(`/api/invoices/${f.salesInvoiceId}/issue`, "POST");
    const issued = await json(r);
    const after = await db.financeFlag.findUnique({ where: { id: f.id } });
    if (r.ok) ok(after.status === "done" && after.reference === issued.number, "giving the invoice a number marks the flag invoiced, with that number");
    else ok(/bank details/i.test(issued.error ?? ""), "(no bank details here, so it can't be given a number: skipped)");

    // Finance mark a flag done by hand (done in Sage): an unused draft goes
    const j2 = await job(onAcct, `ZZ Inv Leeds ${tag}`);
    await send(`/api/rentals/hires/${j2.id}`, "PATCH", { status: "confirmed" });
    await send(`/api/rentals/hires/${j2.id}/flags`, "POST", { kind: "invoice" });
    let f2 = await flagOf(j2.id, "invoice");
    await mk(f2.id);
    f2 = await flagOf(j2.id, "invoice");
    const draft2 = f2.salesInvoiceId;
    ok(f2.salesInvoice?.lines.length === 1 && f2.salesInvoice.lines[0].description === `${j2.number}\nZZ Inv Leeds ${tag}`, "no crew expenses: just the job line");
    await send(`/api/finance/rentals-flags/${f2.id}`, "PATCH", { status: "done", reference: "ZZ-SAGE-1" });
    ok(!(await db.companyInvoice.findUnique({ where: { id: draft2 } })), "marked invoiced by hand: the unused draft goes");
    await send(`/api/finance/rentals-flags/${f2.id}`, "PATCH", { status: "open" });
    f2 = await flagOf(j2.id, "invoice");
    ok(!f2.salesInvoiceId, "opened again: no draft until Finance make one");
    r = await mk(f2.id);
    const remade = await flagOf(j2.id, "invoice");
    if (remade?.salesInvoiceId) made.invoices.push(remade.salesInvoiceId);
    ok(r.ok && remade.salesInvoice?.status === "draft", "…and they can");
    ok(remade.salesInvoice?.dueDate && remade.dueDate && remade.salesInvoice.dueDate.getTime() === remade.dueDate.getTime() && remade.dueDate.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10), "no payment terms: due on receipt");

    // Pay before the job: the fees invoice is one job line; paid in full marks the fees paid
    const j3 = await job(payFirst, `ZZ Inv Bath ${tag}`);
    await send(`/api/rentals/hires/${j3.id}`, "PATCH", { status: "confirmed" });
    let fees = await flagOf(j3.id, "fees");
    ok(fees && !fees.salesInvoiceId, "confirming a pay-first job flags the fees, with no invoice yet");
    await mk(fees.id);
    fees = await flagOf(j3.id, "fees");
    if (fees?.salesInvoiceId) made.invoices.push(fees.salesInvoiceId);
    ok(fees?.salesInvoice?.lines.length === 1 && fees.salesInvoice.lines[0].description === `${j3.number}\nZZ Inv Bath ${tag}` && fees.salesInvoice.lines[0].unitPrice === 500, "Finance make the fees draft: one job line");
    await db.companyInvoice.update({ where: { id: fees.salesInvoiceId }, data: { number: `ZZ${tag}`, status: "sent" } });
    await db.financeFlag.update({ where: { id: fees.id }, data: { status: "done" } });
    r = await send(`/api/invoices/${fees.salesInvoiceId}/payments`, "POST", { amount: 600, paidOn: "2026-10-30" });
    const feesNow = await db.financeFlag.findUnique({ where: { id: fees.id } });
    ok(r.ok && feesNow.paidAt, "the fees invoice paid in full marks the fees paid");
    // After: only the crew expenses
    await expenses(j3);
    await send(`/api/rentals/hires/${j3.id}/flags`, "POST", { kind: "invoice" });
    await mk((await flagOf(j3.id, "invoice")).id);
    const rest = await flagOf(j3.id, "invoice");
    if (rest?.salesInvoiceId) made.invoices.push(rest.salesInvoiceId);
    ok(rest?.salesInvoice?.lines.length === 1 && rest.salesInvoice.lines[0].description === `${j3.number}\nZZ Inv Bath ${tag}\nCrew expenses` && Math.abs(rest.salesInvoice.lines[0].unitPrice - 102.5) < 0.005, "after the job: just the crew expenses line");
  } finally {
    if (made.entity) {
      await db.crewExpense.deleteMany({ where: { crewId: made.crew ?? -1 } }).catch(() => {});
      const ids = (await db.financeFlag.findMany({ where: { entityId: made.entity }, select: { salesInvoiceId: true } })).map(f => f.salesInvoiceId).filter(Boolean);
      await db.financeFlag.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.companyInvoice.deleteMany({ where: { id: { in: [...new Set([...ids, ...made.invoices])] } } }).catch(() => {});
      await db.crewPlan.deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    }
    if (made.crew) await db.crew.delete({ where: { id: made.crew } }).catch(() => {});
    await db.client.deleteMany({ where: { id: { in: made.clients } } }).catch(() => {});
  }
});
