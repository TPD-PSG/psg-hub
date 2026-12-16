import { run } from "./lib.mjs";

// TWS materials approvers (16 Dec 2026, Toby: "it should be Rich or I"). An admin names them on the
// Materials page; then only they're told about, and approve or send back, a TWS materials PO over the
// limit, and only they finish a TWS stock take, which counters send for checking.
export default () => run("tws-materials-approvers", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  const post = (who, url, body) => who(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const patch = (who, url, body) => who(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const put = (who, url, body) => who(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const before = await db.setting.findUnique({ where: { key: "twsMaterialsApprovers" } });
  let e = null;
  try {
    e = await db.entity.create({ data: { name: "ZZ TWS approvers", slug: "zz-tws-approvers", hasSpace: true, spaceKind: "workshop" } });
    const S = `/api/spaces/${e.slug}/materials`;
    ok((await put(m, S, { materialsApprovers: [member.id] })).status === 403, "only an admin names the approvers");
    ok((await put(a, S, { materialsApprovers: [999999] })).status === 400, "only staff with a login can be named");
    ok((await put(a, S, { materialsApprovers: [member.id] })).status === 200, "an admin names who approves");
    let mat = await (await a(S)).json();
    ok(mat.tws === true && mat.approvers?.includes(member.id) && !!mat.approverNames && mat.canApprove === false, `the Materials page shows who approves, and the admin can no longer approve (${mat.approverNames})`);

    // a materials PO over the limit
    const po = await db.purchaseOrder.create({ data: { number: "PO-2099-871", entityId: e.id, supplierName: "ZZ Timber", status: "draft", raisedById: admin.id, lines: { create: [{ description: "ZZ ply", quantity: 100, unitCost: 30 }] } } });
    await db.notification.deleteMany({ where: { link: { contains: `po=${po.id}` } } });
    const sub = await patch(a, `/api/purchase-orders/${po.id}`, { action: "submit" });
    ok(sub.status === 200 && (await db.purchaseOrder.findUnique({ where: { id: po.id } })).status === "awaiting_approval", "over the limit, it waits for approval");
    const told = await db.notification.findMany({ where: { link: { contains: `po=${po.id}` }, kind: "tws_materials_check" }, select: { userId: true } });
    ok(told.length === 1 && told[0].userId === member.id, `only the named approver is told (${told.map(t => t.userId).join(",")})`);
    const ar = await patch(a, `/api/purchase-orders/${po.id}`, { action: "approve" });
    ok(ar.status === 403 && /Only/.test((await ar.json()).error), "an admin who isn't named can't approve it");
    const appr = await (await a("/api/approvals")).json();
    ok(!JSON.stringify(appr).includes("PO-2099-871"), "it isn't on the admin's Approvals list");
    const sb = await patch(m, `/api/purchase-orders/${po.id}`, { action: "send_back", reason: "ZZ too dear" });
    ok(sb.status === 200 && (await db.purchaseOrder.findUnique({ where: { id: po.id } })).status === "draft", "the named approver can send it back");

    // a stock take
    await db.stockItem.create({ data: { entityId: e.id, name: "ZZ screws", quantity: 10, unitCost: 1 } });
    const tr = await post(a, `/api/spaces/${e.slug}/stock-takes`, {});
    const take = await tr.json();
    let sheet = await (await a(`/api/stock-takes/${take.id}`)).json();
    ok(tr.status === 201 && sheet.canApprove === false && !!sheet.checkers, "the admin counts but isn't the one who finishes");
    await post(a, `/api/stock-takes/${take.id}`, { action: "count", lineId: sheet.lines[0].id, counted: 9 });
    ok((await post(a, `/api/stock-takes/${take.id}`, { action: "finish", lineIds: [sheet.lines[0].id] })).status === 403, "someone not named can't finish it");
    const sc = await post(a, `/api/stock-takes/${take.id}`, { action: "send_for_check" });
    const toldT = await db.notification.findMany({ where: { kind: "tws_materials_check", link: { contains: `stock-take/${take.id}` } }, select: { userId: true } });
    ok(sc.status === 200 && toldT.length === 1 && toldT[0].userId === member.id, "Send for checking tells the named approver");
    const mAppr = await (await m("/api/approvals")).json();
    ok(JSON.stringify(mAppr).includes(`stock-take/${take.id}`), "it's on the approver's Approvals page");
    sheet = await (await m(`/api/stock-takes/${take.id}`)).json();
    const fin = await post(m, `/api/stock-takes/${take.id}`, { action: "finish", lineIds: [sheet.lines[0].id] });
    ok(fin.status === 200 && (await db.stockItem.findFirst({ where: { entityId: e.id } })).quantity === 9, "the named approver finishes it and the level changes");

    ok((await put(a, S, { materialsApprovers: [] })).status === 200 && (await (await a(S)).json()).canApprove === true, "with nobody named, the old rules are back");
  } finally {
    if (before) await db.setting.upsert({ where: { key: "twsMaterialsApprovers" }, update: { value: before.value }, create: { key: "twsMaterialsApprovers", value: before.value } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: "twsMaterialsApprovers" } }).catch(() => {});
    if (e) {
      await db.notification.deleteMany({ where: { link: { contains: e.slug } } }).catch(() => {});
      await db.stockTake.deleteMany({ where: { entityId: e.id } }).catch(() => {});
      await db.purchaseOrder.deleteMany({ where: { entityId: e.id } }).catch(() => {});
      await db.stockItem.deleteMany({ where: { entityId: e.id } }).catch(() => {});
      await db.entity.delete({ where: { id: e.id } }).catch(() => {});
    }
  }
});
