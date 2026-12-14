import { run } from "./lib.mjs";
import { budgetPlan, billNominal } from "../lib/poBudgetCore.ts";

// POs against budget lines (14 Dec 2026)
export default () => run("po-budget-line", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const po = { number: "PO-1", status: "approved", total: 120.456, supplier: "ZZ", firstLine: "Gels", budgetLineId: 5 };
  const up = budgetPlan(po, null);
  ok(up.kind === "upsert" && up.data.committed === 120.46 && up.data.description === "PO PO-1: Gels", "an approved PO commits its total on the line");
  ok(budgetPlan({ ...po, status: "awaiting_approval" }, null).kind === "none", "waiting for approval commits nothing");
  ok(budgetPlan({ ...po, status: "cancelled" }, { id: 9, budgetLineId: 5, spent: 0, issuedForPayment: false }).kind === "delete", "cancelled, its spend row goes");
  ok(budgetPlan({ ...po, status: "cancelled" }, { id: 9, budgetLineId: 5, spent: 50, issuedForPayment: false }).kind === "zero", "unless money was spent on it: then committed goes to 0");
  ok(budgetPlan({ ...po, budgetLineId: null }, { id: 9, budgetLineId: 5, spent: 0, issuedForPayment: false }).kind === "delete", "taken off the budget line, its row goes");
  ok(billNominal(null, "5010", "5000") === "5010" && billNominal("4000", "5010", "5000") === "4000" && billNominal(null, null, "5000") === "5000", "a bill goes to Sage on its own code, else its PO's budget line, else the supplier's");

  const tag = Date.now().toString(36).slice(-5);
  const made = {};
  try {
    made.prod = await db.production.create({ data: { name: `ZZ PO budget ${tag}`, type: "play", status: "pre-production" } });
    made.other = await db.production.create({ data: { name: `ZZ PO other ${tag}`, type: "play", status: "pre-production" } });
    made.line = await db.budgetLine.create({ data: { productionId: made.prod.id, department: "LX", description: "Hires", budgeted: 1000, nominalCode: "5010" } });
    made.otherLine = await db.budgetLine.create({ data: { productionId: made.other.id, department: "Sound", description: "Hires", budgeted: 500 } });
    const a = await login(admin.email), m = await login(member.email);
    const raise = (who, b) => who("/api/finance/purchase-orders", { method: "POST", body: JSON.stringify({ supplierName: `ZZ Lamps ${tag}`, productionId: made.prod.id, lines: [{ description: "Gels", quantity: 2, unitCost: 60 }], ...b }) });
    ok((await raise(a, { budgetLineId: made.otherLine.id })).status === 400, "a budget line from another show is refused");
    let r = await raise(m, { budgetLineId: made.line.id, submit: true });
    if (r.status === 403) r = await raise(a, { budgetLineId: made.line.id, submit: true });
    const p = await r.json();
    made.po = p.id;
    ok(r.status === 201 && p.budgetLineId === made.line.id && p.status === "awaiting_approval", "a PO is raised against a budget line and waits for Finance");
    ok((await db.expense.count({ where: { budgetLineId: made.line.id } })) === 0, "nothing committed while it waits");
    const patch = (who, b) => who(`/api/purchase-orders/${made.po}`, { method: "PATCH", body: JSON.stringify(b) });
    // Approved directly (approval limits stop people approving their own POs, which isn't what's tested here)
    await db.purchaseOrder.update({ where: { id: made.po }, data: { status: "approved", approvedAt: new Date() } });
    r = await patch(a, { action: "budget_line", budgetLineId: made.line.id });
    let e = await db.expense.findMany({ where: { budgetLineId: made.line.id } });
    ok(r.ok && e.length === 1 && e[0].committed === 120 && e[0].poNumber === p.number, "approved, it's committed on the budget line as a spend row");
    ok((await patch(a, { action: "budget_line", budgetLineId: made.otherLine.id })).status === 400, "it can't move to another show's line");
    const list = await (await a("/api/finance/purchase-orders?side=psg")).json();
    const mine = list.pos.find(x => x.id === made.po);
    ok(mine?.budgetLine?.nominal === "5010" && mine.productionId === made.prod.id, "the PO list shows its budget line and Sage code");
    const bl = await (await a(`/api/finance/purchase-orders?budgetLines=${made.prod.id}`)).json();
    ok(bl.budgetLines?.length === 1 && bl.budgetLines[0].label === "LX: Hires", "a show's budget lines can be picked");
    r = await patch(a, { action: "cancel" });
    ok(r.ok && (await db.expense.count({ where: { budgetLineId: made.line.id } })) === 0, "cancelled, the commitment comes off the budget");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (made.po) await db.purchaseOrder.delete({ where: { id: made.po } }).catch(() => {});
    for (const k of ["prod", "other"]) if (made[k]) await db.production.delete({ where: { id: made[k].id } }).catch(() => {});
  }
});
