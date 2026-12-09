import { run } from "./lib.mjs";

// Finance › Purchase orders and Send for PO (8 Dec 2026, Toby): a proper PO section with PSG and TWS
// kept separate; every PSG PO waits for Finance (TWS keep their approval limit); Finance approves or
// sends back with a reason. On a crew booking, freelancers can be sent for a PO before confirming;
// once approved they're ready to confirm. Own test data, removed at the end. No email is sent.
export default () => run("purchase-orders-finance", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const tag = Date.now().toString(36);
  const made = { entities: [], pos: [], crew: [], plans: [], suppliers: [] };
  const F = "/api/finance/purchase-orders";
  const line = cost => [{ description: `ZZ Fpo item ${tag}`, quantity: 1, unitCost: cost }];
  try {
    // ── A PSG PO always waits for Finance ─────────────────────────────────────
    ok((await m(F)).status >= 401, "Purchase orders is a Finance page");
    let r = await send(a, F, "POST", { supplierName: `ZZ Fpo Supplies ${tag}`, lines: line(20), submit: true });
    let po = await json(r);
    made.pos.push(po.id);
    ok(r.status === 201 && po.status === "awaiting_approval", "a £20 PSG PO still waits for Finance");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, kind: "po_approval", title: { contains: po.number } } })), "Finance is told it's waiting");
    ok((await send(a, F, "POST", { lines: line(20), submit: true })).status === 400, "sending it needs a supplier");

    // ── TWS kept separate, with their limit ─────────────────────────────────
    const tws = await db.entity.create({ data: { name: `ZZ Fpo Workshop ${tag}`, slug: `zz-fpo-${tag}`, hasSpace: true, spaceKind: "workshop" } });
    made.entities.push(tws.id);
    ok((await send(a, F, "POST", { entityId: tws.id, supplierName: "ZZ Fpo", lines: line(20), submit: true })).status === 400, "TWS POs aren't raised here");
    r = await send(a, `/api/spaces/${tws.slug}/purchase-orders`, "POST", { supplierName: `ZZ Fpo Timber ${tag}`, lines: line(20), submit: true });
    const twsPo = await json(r);
    made.pos.push(twsPo.id);
    ok(r.status === 201 && twsPo.status === "approved", "a small TWS PO is approved at once (their limit)");
    const psgList = await json(await a(`${F}?side=psg&meta=1`)), twsList = await json(await a(`${F}?side=tws`));
    ok(psgList.pos.some(p => p.id === po.id) && !psgList.pos.some(p => p.id === twsPo.id), "the PSG list has PSG POs only");
    ok(twsList.pos.some(p => p.id === twsPo.id) && !twsList.pos.some(p => p.id === po.id), "the TWS list has TWS POs only");
    ok(Array.isArray(psgList.suppliers) && Array.isArray(psgList.productions) && !psgList.entities.some(e => e.id === tws.id), "the new PO form offers PSG companies only");

    // ── Send back, send again, approve ──────────────────────────────────────
    const P = `/api/purchase-orders/${po.id}`;
    ok((await send(a, P, "PATCH", { action: "send_back" })).status === 400, "sending back needs a reason");
    r = await send(a, P, "PATCH", { action: "send_back", reason: "Wrong supplier" });
    let row = (await json(await a(`${F}?side=psg`))).pos.find(p => p.id === po.id);
    ok(r.ok && row.status === "draft" && row.sentBack === "Wrong supplier", "sent back with the reason showing");
    await send(a, P, "PATCH", { action: "submit" });
    row = (await json(await a(`${F}?side=psg`))).pos.find(p => p.id === po.id);
    ok(row.status === "awaiting_approval" && row.sentBack === null, "sent to Finance again");
    r = await send(a, P, "PATCH", { action: "approve" });
    ok(r.ok && (await db.purchaseOrder.findUnique({ where: { id: po.id } })).approvedById === admin.id, "Finance approves it");

    // ── Send for PO from a crew booking ─────────────────────────────────────
    const fr = await db.crew.create({ data: { name: `ZZ Fpo Fran ${tag}`, discipline: "LX", worksFor: "psg", workerType: "freelancer" } });
    const cr = await db.crew.create({ data: { name: `ZZ Fpo Cal ${tag}`, discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(fr.id, cr.id);
    await db.crewPersonRate.create({ data: { crewId: fr.id, position: null, dayRate: 250, halfDayRate: 150 } });
    const cell = { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const pc = { days: [{ id: "d1", date: "2099-05-04", label: "" }, { id: "d2", date: "2099-05-05", label: "" }], roles: [{ id: "rl", role: "ZZ Fpo hand", type: "freelancer", kit: null }], cells: { "rl:d1": cell, "rl:d2": cell } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ Fpo job ${tag}`, status: "confirmed", pmId: admin.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const kf = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "rl", crewId: fr.id, dayIds: '["d1","d2"]', status: "pencil", token: `zzfpo1${tag}abcdefghijklmnopq` } });
    const kc = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "rl", crewId: cr.id, dayIds: '["d1"]', status: "pencil", token: `zzfpo2${tag}abcdefghijklmnopq` } });
    const R = `/api/crew/plans/${plan.id}/po-request`;
    ok((await send(a, R, "POST", { pickIds: [kc.id] })).status === 400, "only freelancers are sent for a PO");
    r = await send(a, R, "POST", { pickIds: [kf.id, kc.id] });
    let d = await json(r);
    const cpo = await db.purchaseOrder.findFirst({ where: { crewPlanId: plan.id, crewId: fr.id }, include: { lines: true } });
    ok(r.ok && d.sent === 1 && d.skipped.includes(`ZZ Fpo Cal ${tag}`) && cpo?.status === "awaiting_approval" && cpo.lines.length === 2, "the freelancer's PO goes to Finance before they're confirmed");
    ok(d.pos?.some(x => x.crewId === fr.id && x.status === "awaiting_approval"), "the booking shows the PO waiting for Finance");
    // The booking changing doesn't lose it (still pencilled)
    await send(a, `/api/crew/plans/${plan.id}/people/${kf.id}`, "PUT", { dayIds: ["d1"] });
    let again = await db.purchaseOrder.findUnique({ where: { id: cpo.id }, include: { lines: true } });
    ok(again.status === "awaiting_approval" && again.lines.length === 1, "their days change: the same PO, updated, still with Finance");
    r = await send(a, `/api/purchase-orders/${cpo.id}`, "PATCH", { action: "approve" });
    d = await json(await a(`/api/crew/plans/${plan.id}/people`));
    ok(r.ok && (d.pos ?? []).some(x => x.crewId === fr.id && x.status === "approved"), "approved: ready to confirm");
    await send(a, `/api/crew/plans/${plan.id}/send`, "POST", { as: "confirmed", pickIds: [kf.id] });
    again = await db.purchaseOrder.findUnique({ where: { id: cpo.id } });
    ok(again.status === "approved", "confirming them keeps the approved PO");
    // A changed PO goes back to Finance
    await send(a, `/api/crew/plans/${plan.id}/people/${kf.id}`, "PUT", { dayIds: ["d1", "d2"] });
    ok((await db.purchaseOrder.findUnique({ where: { id: cpo.id } })).status === "awaiting_approval", "their days change after approval: back to Finance");
    // Released: cancelled
    await send(a, `/api/crew/plans/${plan.id}/people/${kf.id}`, "PUT", { status: "released" });
    ok((await db.purchaseOrder.findUnique({ where: { id: cpo.id } })).status === "cancelled", "let go: the PO is cancelled");
    const cr2 = await json(await a(`${F}?side=psg`));
    ok(cr2.pos.some(p => p.id === cpo.id && p.for?.kind === "crew"), "crew POs are in the PSG list, marked as a crew booking");
    ok((await a("/finance?tab=pos")).status === 200, "the Finance page opens on Purchase orders");
  } finally {
    const crewPos = await db.purchaseOrder.findMany({ where: { crewPlanId: { in: made.plans } }, select: { id: true } });
    const sups = (await db.crew.findMany({ where: { id: { in: made.crew } }, select: { supplierId: true } })).flatMap(c => (c.supplierId ? [c.supplierId] : []));
    await db.purchaseOrder.deleteMany({ where: { id: { in: [...made.pos.filter(Boolean), ...crewPos.map(p => p.id)] } } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: "ZZ Fpo" } }, { kind: { in: ["po_approval", "po_decided"] }, userId: admin.id }] } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: sups } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made.entities } } }).catch(() => {});
  }
});
