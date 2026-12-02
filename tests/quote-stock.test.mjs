import { run } from "./lib.mjs";

// Help desk #6 (2 Dec 2026): a material typed into a quote that isn't in stock can be added to the
// quote company's stock list for next time, with nothing in stock and no double entries.
export default () => run("quote-stock", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, , admin] = users;
  const made = {};
  try {
    made.ws = await db.entity.create({ data: { name: "Quote stock test workshop", slug: "quote-stock-test", hasSpace: true, spaceKind: "workshop" } });
    made.plain = await db.entity.create({ data: { name: "Quote stock test co" } });
    const a = await login(admin.email), c = await login(client.email);
    const add = (who, body) => who("/api/quotes/stock", { method: "POST", body: JSON.stringify(body) });
    let r = await add(a, { entityId: made.ws.id, name: "  Birch ply 18mm test ", unit: "sheets", unitCost: "41.5" });
    const d = await r.json();
    const row = d.item && await db.stockItem.findUnique({ where: { id: d.item.id } });
    ok(r.status === 201 && row?.name === "Birch ply 18mm test" && row.unit === "sheets" && row.unitCost === 41.5 && row.quantity === 0 && row.entityId === made.ws.id, "a material from a quote goes on the company's stock list, with nothing in stock");
    ok(!(await db.stockMove.count({ where: { itemId: row.id } })), "…and no stock movement");
    r = await add(a, { entityId: made.ws.id, name: "BIRCH PLY 18MM TEST" });
    ok(r.status === 409 && (await r.json()).item?.id === row.id && (await db.stockItem.count({ where: { entityId: made.ws.id } })) === 1, "the same name again isn't added twice");
    ok((await add(a, { entityId: made.plain.id, name: "Something" })).status === 400, "a company without a stock list is refused");
    ok((await add(a, { entityId: made.ws.id, name: "  " })).status === 400 && (await add(a, { entityId: made.ws.id, name: "X", unitCost: -1 })).status === 400, "no name or a negative cost is refused");
    ok([401, 403, 302, 307].includes((await add(c, { entityId: made.ws.id, name: "Client try" })).status), "clients can't add stock");
    ok([401, 302, 307].includes((await anon("/api/quotes/stock", { method: "POST", body: "{}" })).status), "signed out, nothing");
    ok(!(await db.stockItem.count({ where: { name: "Client try" } })), "…and nothing was added for them");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    for (const e of [made.ws, made.plain]) if (e) await db.entity.delete({ where: { id: e.id } }).catch(() => {});
  }
});
