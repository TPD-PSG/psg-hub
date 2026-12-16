import { run } from "./lib.mjs";

// Workshop stock codes, QR labels, scanning out to a build and stock takes (8 Dec 2026, Toby).
// Every item gets a code (Flex's number if it came from Flex, else the next number). Scan out books
// several items out to one build at once, all or nothing. A stock take counts everything or one section;
// anyone counts, a workshop manager ticks which differences to accept, and only those levels change,
// by the difference (so moves after the count still count). Uncounted items stay as they are.
export default () => run("stock-take", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
  const send = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body) });
  const made = { entity: null, job: null };
  try {
    made.entity = await db.entity.create({ data: { name: "Stock take test co", slug: "stock-take-test", hasSpace: true } });
    const E = made.entity.id, S = "/api/spaces/stock-take-test";
    made.job = await db.job.create({ data: { number: "J-2099-971", title: "Stock take test build", jobType: "workshop", entityId: E, price: 1000 } });
    const fromFlex = await db.stockItem.create({ data: { entityId: E, name: "M10 nut", quantity: 100, unitCost: 0.1, section: "Fixings", flexCode: "01140" } });
    const plain = await db.stockItem.create({ data: { entityId: E, name: "PVA glue", unit: "L", quantity: 5, unitCost: 4, section: "Glue" } });

    // Codes and labels
    let mat = await (await m(`${S}/materials`)).json();
    const code = id => mat.items.find(i => i.id === id)?.code;
    ok(code(fromFlex.id) === "01140" && code(plain.id) === "01141", "items get codes: Flex's number, then the next one");
    let r = await send(m, `${S}/stock`, { name: "18mm ply", unit: "sheets", quantity: 20, unitCost: 30, section: "Sheet" });
    const ply = await r.json();
    ok(r.status === 201 && ply.code === "01142", "a new item gets the next code");
    r = await m(`/api/stock/${ply.id}/qr`);
    ok(r.status === 200 && r.headers.get("content-type") === "image/png", "its QR label image is there");
    ok((await f(`/api/stock/${ply.id}/qr`)).status === 403, "freelancers can't get stock labels");
    ok((await m("/spaces/stock-take-test/materials/labels?section=Sheet", { headers: { accept: "text/html" } })).status === 200, "the labels page opens");
    r = await m(`/spaces/stock-take-test/materials/labels?ids=${ply.id}`, { headers: { accept: "text/html" } });
    const lh = await r.text();
    ok(r.status === 200 && lh.includes("Pick which labels") && lh.includes("Show all labels again") && (lh.match(/alt="QR code for /g) ?? []).length === 1, "single labels can be picked on the labels page");

    // Scan out to a build
    ok((await send(m, `${S}/materials/scan-out`, { kind: "book_out", lines: [{ itemId: ply.id, quantity: 2 }] })).status === 400, "scanning out needs a build");
    r = await send(m, `${S}/materials/scan-out`, { kind: "book_out", jobId: made.job.id, lines: [{ itemId: ply.id, quantity: 2 }, { itemId: fromFlex.id, quantity: 500 }] });
    ok(r.status === 400 && /Only 100/.test((await r.json()).error) && (await db.stockItem.findUnique({ where: { id: ply.id } })).quantity === 20, "more than is in stock: nothing goes out");
    r = await send(m, `${S}/materials/scan-out`, { kind: "book_out", jobId: made.job.id, lines: [{ itemId: ply.id, quantity: 2 }, { itemId: ply.id, quantity: 1 }, { itemId: fromFlex.id, quantity: 10 }] });
    let x = await r.json();
    ok(r.status === 200 && x.lines === 2 && x.value === 91, "two items booked out together (the same one scanned twice adds up)");
    ok((await db.stockItem.findUnique({ where: { id: ply.id } })).quantity === 17 && (await db.stockMove.count({ where: { itemId: ply.id, jobId: made.job.id, kind: "book_out" } })) === 1, "stock comes off and goes on the build");
    r = await send(m, `${S}/materials/scan-out`, { kind: "return", jobId: made.job.id, lines: [{ itemId: ply.id, quantity: 1 }] });
    ok(r.status === 200 && (await db.stockItem.findUnique({ where: { id: ply.id } })).quantity === 18, "scanning back in returns it");

    // Stock take
    r = await send(m, `${S}/stock-takes`, { section: "Nothing here" });
    ok(r.status === 400, "a section with nothing in it can't be counted");
    r = await send(m, `${S}/stock-takes`, {});
    const take = await r.json();
    ok(r.status === 201 && take.number === 1, "anyone on staff starts a stock take of everything");
    ok((await send(m, `${S}/stock-takes`, { section: "Glue" })).status === 400, "only one stock take at a time");
    let sheet = await (await m(`/api/stock-takes/${take.id}`)).json();
    ok(sheet.lines.length === 3 && sheet.summary.toCount === 3 && sheet.canApprove === false, "its sheet lists every item to count");
    const line = id => sheet.lines.find(l => l.itemId === id);
    ok((await send(m, `/api/stock-takes/${take.id}`, { action: "count", lineId: line(ply.id).id, counted: -1 })).status === 400, "a count can't be negative");
    r = await send(m, `/api/stock-takes/${take.id}`, { action: "count", lineId: line(ply.id).id, counted: 15 });
    x = await r.json();
    ok(r.status === 200 && x.line.expected === 18 && x.line.counted === 15 && x.summary.short === 1, "a count is kept next to what the Hub expected");
    await send(m, `/api/stock-takes/${take.id}`, { action: "count", lineId: line(plain.id).id, counted: 5 });
    // booked out after counting: still counts when the level changes
    await send(m, `${S}/materials/scan-out`, { kind: "book_out", jobId: made.job.id, lines: [{ itemId: ply.id, quantity: 3 }] });
    ok((await send(m, `/api/stock-takes/${take.id}`, { action: "finish", lineIds: [line(ply.id).id] })).status === 403, "staff who aren't workshop managers can't finish it");
    sheet = await (await a(`/api/stock-takes/${take.id}`)).json();
    ok(sheet.canApprove && sheet.summary.differences === 1 && sheet.summary.value === -90, "the manager sees one difference worth −£90");
    r = await send(a, `/api/stock-takes/${take.id}`, { action: "finish", lineIds: sheet.lines.map(l => l.id) });
    x = await r.json();
    ok(r.status === 200 && x.applied === 1 && x.value === -90, "finishing changes the one level that was different");
    ok((await db.stockItem.findUnique({ where: { id: ply.id } })).quantity === 12, "by the difference: 18 expected, 15 counted, 3 booked out since → 12");
    ok((await db.stockItem.findUnique({ where: { id: fromFlex.id } })).quantity === 90 && (await db.stockItem.findUnique({ where: { id: plain.id } })).quantity === 5, "uncounted and matching items stay as they are");
    ok((await db.stockMove.findFirst({ where: { itemId: ply.id, kind: "adjust", note: "Stock take 1" } }))?.change === -3, "the change is in the item's history");
    ok((await send(m, `/api/stock-takes/${take.id}`, { action: "count", lineId: line(plain.id).id, counted: 1 })).status === 400, "a finished stock take can't be counted");
    r = await send(m, `${S}/stock-takes`, { section: "Glue" });
    const t2 = await r.json();
    ok(r.status === 201 && t2.number === 2 && (await db.stockTakeLine.count({ where: { takeId: t2.id } })) === 1, "a stock take of one section has just that section");
    ok((await send(a, `/api/stock-takes/${t2.id}`, { action: "cancel" })).status === 200 && (await db.stockTake.findUnique({ where: { id: t2.id } })).status === "cancelled", "a manager can cancel one");
    ok((await f(`${S}/stock-takes`)).status === 403, "freelancers can't see stock takes");

    // …unless ticked "Can use Materials & kit" in Admin › Users, in their own company's space (15 Dec 2026)
    const was = await db.user.findUnique({ where: { id: free.id }, select: { permissions: true, homeEntityId: true } });
    try {
      await db.user.update({ where: { id: free.id }, data: { homeEntityId: E, permissions: JSON.stringify({ modules: ["productions", "tasks"], allProductions: false, entityIds: [E], materials: true }) } });
      const f2 = await login(free.email);
      mat = await (await f2(`${S}/materials`)).json();
      ok(mat.items?.length >= 3 && mat.canPo === false && mat.pos.length === 0 && mat.canImport === false && mat.canApprove === false, "a freelancer with the Materials tick sees the stock, but no purchase orders");
      r = await send(f2, `${S}/stock`, { name: "ZZ freelancer timber", unit: "lengths", quantity: 4, unitCost: 3, section: "Sheet" });
      const fx = await r.json();
      ok(r.status === 201, "…adds a stock item");
      ok((await f2(`/api/stock/${fx.id}`, { method: "PATCH", body: JSON.stringify({ reorderLevel: 2 }) })).ok && (await send(f2, `/api/stock/${fx.id}/moves`, { kind: "count", quantity: 7 })).ok && (await db.stockItem.findUnique({ where: { id: fx.id } })).quantity === 7, "…changes it and counts it");
      ok((await send(f2, `${S}/materials/scan-out`, { kind: "book_out", jobId: made.job.id, lines: [{ itemId: fx.id, quantity: 1 }] })).ok && (await f2(`/api/stock/${fx.id}/qr`)).ok, "…scans out to a build and prints labels");
      ok((await f2(`${S}/stock-takes`)).ok, "…and sees stock takes");
      ok((await send(f2, `${S}/purchase-orders`, { supplierName: "ZZ Timber", lines: [{ description: "Ply", quantity: 1, unitCost: 10 }], submit: true })).status === 403, "…but can't raise a purchase order");
      ok((await f2("/spaces/stock-take-test/materials", { headers: { accept: "text/html" }, redirect: "manual" })).status === 200, "…and the Materials page opens for them");
      await db.user.update({ where: { id: free.id }, data: { permissions: JSON.stringify({ modules: ["productions", "tasks"], allProductions: false, entityIds: [E] }) } });
      const f3 = await login(free.email);
      ok((await f3(`${S}/materials`)).status === 403 && (await f3("/spaces/stock-take-test/materials", { headers: { accept: "text/html" }, redirect: "manual" })).status === 307, "without the tick they're sent back to My work");
    } finally {
      await db.user.update({ where: { id: free.id }, data: { permissions: was.permissions, homeEntityId: was.homeEntityId } });
    }
  } finally {
    if (made.entity) {
      await db.stockTake.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.stockMove.deleteMany({ where: { item: { entityId: made.entity.id } } }).catch(() => {});
      await db.stockItem.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      if (made.job) await db.job.delete({ where: { id: made.job.id } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
  }
});
