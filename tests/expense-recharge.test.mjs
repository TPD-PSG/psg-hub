import crypto from "crypto";
import { run } from "./lib.mjs";
import { claimItem, haulageItem, parseKeys, psgItem, rechargeLines } from "../lib/rechargeCore.ts";
import { stillToRecharge } from "../lib/budgetReport.ts";

// Production expenses recharged to the client (12 Dec 2026): PSG expenses, rechargeable haulage and approved
// claims linked to a show, ready or not and why, one draft invoice per show a line per cost (4906, 20% VAT, no
// markup), never billed twice, freed when the draft goes, and left out on request. ZZ Example records, removed at the end.
export default () => run("expense-recharge", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  // The rules
  const base = { description: "Paint", supplier: "ZZ Paints", committed: 0, paymentDue: null, createdAt: "2026-11-02T10:00:00Z", invoicedToClient: false, recharge: true };
  ok(psgItem({ ...base, id: 1, committed: 100.5, spent: 120.6 }).state === "ready" && psgItem({ ...base, id: 1, committed: 100.5, spent: 120.6 }).amount === 100.5, "a PSG expense is billed at its Net Cost, not the Gross (VAT goes on the invoice)");
  ok(psgItem({ ...base, id: 1, spent: 60, committed: 0 }).why?.includes("Net Cost"), "…one with only a Gross Cost waits for its Net Cost");
  ok(psgItem({ ...base, id: 1, committed: 10, invoicedToClient: true }).state === "outside", "ticked 'Invoiced to client' counts as billed outside the Hub");
  ok(psgItem({ ...base, id: 1, committed: 10, recharge: false }).state === "left_out", "a cost Finance left out isn't recharged");
  ok(psgItem({ ...base, id: 1, committed: 10, rechargeInvoice: { id: 9, number: "S-1", status: "sent" } }).state === "invoiced", "a cost on a live invoice is invoiced");
  ok(psgItem({ ...base, id: 1, committed: 10, rechargeInvoice: { id: 9, number: "S-1", status: "void" } }).state === "ready", "…on a void one it's ready again");
  // The Budget tab's client PDF lists rechargeables still to invoice the same way (15 Dec 2026)
  const mv = { rechargeable: true, invoicedToClient: false, rechargeInvoiceId: null, rechargeInvoice: null };
  ok(stillToRecharge(mv) && !stillToRecharge({ ...mv, invoicedToClient: true }) && !stillToRecharge({ ...mv, rechargeable: false }), "budget PDF: a rechargeable not yet billed is to invoice");
  ok(!stillToRecharge({ ...mv, rechargeInvoiceId: 9, rechargeInvoice: { status: "sent", voidedAt: null } }) && stillToRecharge({ ...mv, rechargeInvoiceId: 9, rechargeInvoice: { status: "void", voidedAt: null } }) && stillToRecharge({ ...mv, rechargeInvoiceId: 9, rechargeInvoice: { status: "sent", voidedAt: "2026-12-15" } }), "…on a live invoice it isn't, on a voided one it is again");
  const h = { id: 2, haulageCompany: "ZZ Trucks", fromLocation: "Yard", toLocation: "Theatre", cargo: "Set", departureAt: "2026-11-05T08:00:00Z", rechargeable: true, invoicedToClient: false };
  ok(haulageItem({ ...h, actualCost: null, estimatedCost: 800 }).why?.includes("estimate") && haulageItem({ ...h, actualCost: 750, estimatedCost: 800 }).amount === 750, "haulage is billed at its actual cost, not an estimate");
  const c = { id: 3, description: "Taxi", supplier: null, netAmount: 40, date: "2026-11-04", createdAt: "2026-11-04", invoicedToClient: false, recharge: true };
  ok(claimItem({ ...c, status: "pending" }).why === "Waiting for approval" && claimItem({ ...c, status: "approved" }).state === "ready" && claimItem({ ...c, status: "rejected" }).state === "left_out", "a claim is ready once approved; a rejected one never is");
  const lines = rechargeLines("ZZ Show", [psgItem({ ...base, id: 1, committed: 100, paymentDue: "2026-11-10" }), claimItem({ ...c, status: "paid" })]);
  ok(lines.length === 2 && lines[0].description.includes("Expense claim: Taxi") && lines.every(l => l.nominalCode === "4906" && l.vatRate === 20 && l.quantity === 1) && lines[1].unitPrice === 100, "a line per cost, oldest first, at cost, 4906 with 20% VAT");
  ok(parseKeys(["psg:1", "claim:22", "bad", "haulage:x"]).length === 2 && parseKeys("x") === null, "only proper cost keys are taken");

  // Through the Hub
  const [free, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
  const tag = crypto.randomBytes(3).toString("hex");
  const json = r => r.json().catch(() => ({}));
  const made = { prod: null, client: null, ent: null };
  const post = (who, body) => who("/api/finance/recharges", { method: "POST", body: JSON.stringify(body) });
  try {
    made.ent = await db.entity.create({ data: { name: `ZZ Example Recharge Co ${tag}` } });
    made.client = await db.client.create({ data: { name: `ZZ Example Producer ${tag}`, type: "promoter" } });
    made.prod = await db.production.create({ data: { name: `ZZ Example Show ${tag}`, type: "Musical", entityId: made.ent.id, bdClientId: made.client.id } });
    const pid = made.prod.id;
    const line = await db.budgetLine.create({ data: { productionId: pid, department: "Set", description: "Set build", budgeted: 10000 } });
    const e1 = await db.expense.create({ data: { budgetLineId: line.id, description: "Timber", supplier: "ZZ Timber", committed: 400, spent: 480, isPSGExpense: true } });
    const e2 = await db.expense.create({ data: { budgetLineId: line.id, description: "Screws", committed: 25, spent: 30, isPSGExpense: true } });
    const e3 = await db.expense.create({ data: { budgetLineId: line.id, description: "Old one", committed: 60, isPSGExpense: true, invoicedToClient: true } });
    await db.expense.create({ data: { budgetLineId: line.id, description: "Client paid this", spent: 900, isPSGExpense: false } });
    const hm = await db.haulageMovement.create({ data: { productionId: pid, haulageCompany: "ZZ Trucks", fromLocation: "Yard", toLocation: "Theatre", departureAt: new Date("2026-11-05T08:00:00Z"), estimatedCost: 800, rechargeable: true } });
    const cl = await db.productionExpense.create({ data: { productionId: pid, description: "Taxi", netAmount: 40, vatAmount: 8, status: "pending" } });

    ok((await m("/api/finance/recharges")).status === 403 && (await f("/api/finance/recharges")).status === 403, "it's Finance only");
    let show = (await json(await a("/api/finance/recharges"))).shows?.find(s => s.id === pid);
    ok(show && show.ready === 2 && show.readyTotal === 425 && show.notReady === 2, "the show lists its two ready PSG expenses, and the estimate-only haulage and pending claim as not ready");
    ok(show.items.find(x => x.kind === "psg" && x.id === e3.id)?.state === "outside" && !show.items.some(x => x.description === "Client paid this"), "an old hand-ticked one counts as billed; the client's own spend isn't listed");

    ok((await post(m, { action: "invoice", productionId: pid })).status === 403, "only Finance make the invoice");
    await db.haulageMovement.update({ where: { id: hm.id }, data: { actualCost: 750 } });
    await db.productionExpense.update({ where: { id: cl.id }, data: { status: "approved" } });
    let r = await post(a, { action: "invoice", productionId: pid, keys: [`psg:${e1.id}`, `haulage:${hm.id}`, `claim:${cl.id}`] });
    const res = await json(r);
    const inv = await db.companyInvoice.findUnique({ where: { id: res.invoiceId ?? 0 }, include: { lines: true } });
    ok(r.status === 200 && inv?.status === "draft" && inv.type === "sales" && inv.clientId === made.client.id && inv.entityId === made.ent.id, "Make the invoice makes a draft sales invoice for the show's client and company");
    ok(inv?.lines.length === 3 && inv.netAmount === 1190 && inv.lines.every(l => l.nominalCode === "4906"), "a line per chosen cost at cost, coded 4906 (the unticked one stays out)");
    ok((await db.expense.findUnique({ where: { id: e1.id } })).rechargeInvoiceId === inv.id && (await db.haulageMovement.findUnique({ where: { id: hm.id } })).rechargeInvoiceId === inv.id && (await db.productionExpense.findUnique({ where: { id: cl.id } })).rechargeInvoiceId === inv.id, "each cost is linked to its invoice");
    ok((await json(await post(a, { action: "invoice", productionId: pid, keys: [`psg:${e1.id}`] }))).error === "Nothing ready to recharge", "a cost can't go on a second invoice");
    show = (await json(await a("/api/finance/recharges"))).shows.find(s => s.id === pid);
    ok(show.ready === 1 && show.items.find(x => x.kind === "haulage").invoice?.id === inv.id, "the list shows the invoice and only the screws still to recharge");
    const spend = await json(await a("/api/finance/production-spend"));
    ok(spend.psgExpenses?.find(x => x.id === e1.id)?.rechargeInvoice?.id === inv.id, "Spending › Production expenses shows the recharge invoice too");

    // Left out, then back
    r = await post(a, { action: "recharge", productionId: pid, key: `psg:${e2.id}`, recharge: false });
    show = (await json(await a("/api/finance/recharges"))).shows.find(s => s.id === pid);
    ok(r.status === 200 && show.ready === 0 && show.items.find(x => x.id === e2.id && x.kind === "psg").state === "left_out", "Don't recharge leaves a cost out");
    await post(a, { action: "recharge", productionId: pid, key: `psg:${e2.id}`, recharge: true });
    // Haulage left out stays listed (its "Rechargeable to client" tick isn't touched) and can come back
    const h2 = await db.haulageMovement.create({ data: { productionId: pid, haulageCompany: "ZZ Vans", fromLocation: "Theatre", toLocation: "Yard", departureAt: new Date("2026-11-30T08:00:00Z"), actualCost: 200, rechargeable: true } });
    await post(a, { action: "recharge", productionId: pid, key: `haulage:${h2.id}`, recharge: false });
    show = (await json(await a("/api/finance/recharges"))).shows.find(s => s.id === pid);
    ok(show.items.find(x => x.kind === "haulage" && x.id === h2.id)?.state === "left_out" && (await db.haulageMovement.findUnique({ where: { id: h2.id } })).rechargeable, "haulage left out stays on the list, still ticked rechargeable");
    await post(a, { action: "recharge", productionId: pid, key: `haulage:${h2.id}`, recharge: true });
    ok((await json(await a("/api/finance/recharges"))).shows.find(s => s.id === pid).items.find(x => x.kind === "haulage" && x.id === h2.id)?.state === "ready", "…and Recharge after all puts it back");
    await db.haulageMovement.delete({ where: { id: h2.id } });
    // The show's Budget tab shows where each PSG expense stands
    const pd = await json(await a(`/api/productions/${pid}`));
    const pe = (pd.budgetLines ?? []).flatMap(l => l.expenses ?? []).find(x => x.id === e1.id);
    ok(!!pe && pe.rechargeInvoice?.id === inv.id, "the show's budget knows the recharge invoice");
    ok((await post(a, { action: "recharge", productionId: pid + 100000, key: `psg:${e2.id}`, recharge: false })).status === 404, "…only on a show that's there");

    // Deleting the draft frees its costs; voiding an issued one does too
    await db.companyInvoice.delete({ where: { id: inv.id } });
    show = (await json(await a("/api/finance/recharges"))).shows.find(s => s.id === pid);
    ok(show.ready === 4, "deleting the draft puts its costs back to recharge");
    const all = await json(await post(a, { action: "invoice", productionId: pid }));
    ok(all.costs === 4, "with nothing chosen, every ready cost goes on");
    await db.companyInvoice.update({ where: { id: all.invoiceId }, data: { status: "void", voidedAt: new Date() } });
    ok((await json(await a("/api/finance/recharges"))).shows.find(s => s.id === pid).ready === 4, "voiding the invoice puts them back too");

    await db.production.update({ where: { id: pid }, data: { bdClientId: null } });
    ok((await json(await post(a, { action: "invoice", productionId: pid }))).error?.includes("its client"), "a show needs its client before invoicing");
  } finally {
    if (made.prod) {
      await db.companyInvoice.deleteMany({ where: { productionId: made.prod.id } });
      await db.productionExpense.deleteMany({ where: { productionId: made.prod.id } });
      await db.production.delete({ where: { id: made.prod.id } });
    }
    if (made.client) await db.client.delete({ where: { id: made.client.id } });
    if (made.ent) await db.entity.delete({ where: { id: made.ent.id } });
    ok(!(await db.production.count({ where: { name: { endsWith: tag } } })) && !(await db.companyInvoice.count({ where: { production: { endsWith: tag } } })), "nothing left behind");
  }
});
