import { run } from "./lib.mjs";

// Import from Flex (8 Dec 2026): a workshop's materials from Flex's inventory export. Dry run first;
// new items come in with Flex's group as the section, its cost as £ each and its stock as opening stock;
// items already here keep their stock and only get gaps filled; virtual and discontinued items are left
// out; importing the same file again changes nothing. Workshop managers and admins only.
const HEAD = ["ITEM_NAME", "ITEM_BARCODE", "QTY_OWNED", "GROUP", "GROUP2", "ITEM_PURCHASE_COST", "IS_VIRTUAL_ITEM", "IS_DISCONTINUED", "Each Cost"];
const row = a => a.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",");
const CSV = [HEAD, // the same shape as Flex's export, with thousands commas
  ["18mm Birch Ply 2440 x 1220", "90001", "12", "Scenic Workshop", "Sheet Wood", "0.00", "N", "N", "48.50"],
  ["M12 Hex Bolt 100mm", "90002", "0", "Scenic Workshop", "Bolts & Washers 2", "3.89", "N", "N", ""],
  ["Stage Weight Big", "90003", "1", "Scenic Workshop", "Steel", "0.00", "N", "N", "1,934.00"],
  ["Mystery Thing", "90004", "0", "Scenic Workshop", "", "0.00", "N", "N", ""],
  ["8x4 Flattage Build", "90005", "10", "Scenic Workshop", "", "0.00", "Y", "N", ""],
  ["Old Glue", "90006", "3", "Scenic Workshop", "Glue", "2.00", "N", "Y", ""],
  ["Existing Gaffer Tape", "90007", "40", "Scenic Workshop", "Consumables", "5.00", "N", "N", "5.00"],
].map(row).join("\r\n");

export default () => run("flex-stock-import", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
  const post = (who, body) => who("/api/spaces/flex-import-test/materials/import-flex", { method: "POST", body: JSON.stringify(body) });
  const made = { entity: null };
  try {
    made.entity = await db.entity.create({ data: { name: "Flex import test co", slug: "flex-import-test", hasSpace: true } });
    const E = made.entity.id;
    const tape = await db.stockItem.create({ data: { entityId: E, name: "existing gaffer tape", unit: "rolls", quantity: 7 } });

    ok((await post(f, { csv: CSV })).status === 403, "a freelancer can't import");
    const memberIsManager = (await db.user.findUnique({ where: { email: member.email } }))?.workshopManager;
    if (!memberIsManager) ok((await post(m, { csv: CSV })).status === 403, "staff who aren't workshop managers can't import");
    let r = await post(a, { csv: "name,qty\nPly,3" });
    ok(r.status === 400 && /Flex inventory export/.test((await r.json()).error), "a file that isn't a Flex export is refused");
    const mat = await (await a("/api/spaces/flex-import-test/materials")).json();
    ok(mat.canImport === true, "Materials & kit shows Import from Flex to an admin");

    r = await post(a, { csv: CSV });
    const dry = await r.json();
    ok(r.status === 200 && dry.dryRun && (await db.stockItem.count({ where: { entityId: E } })) === 1, "the dry run changes nothing");
    ok(dry.summary.new === 4 && dry.summary.update === 1 && dry.summary.skipped === 2, "4 new, 1 already here, virtual and discontinued left out");
    const by = n => dry.rows.find(x => x.name === n);
    ok(by("Stage Weight Big")?.unitCost === 1934, "thousands commas are read");
    ok(by("M12 Hex Bolt 100mm")?.section === "Bolts & Washers" && by("M12 Hex Bolt 100mm")?.unitCost === 3.89, "Flex's copy number is dropped from the section; purchase cost used when there's no Each Cost");
    ok(by("Mystery Thing")?.section === null && by("Mystery Thing")?.problems.includes("No cost in Flex"), "no group goes in Other, and no cost is flagged");
    const t = by("Existing Gaffer Tape");
    ok(t?.action === "update" && t.matchedOn === "name" && t.itemId === tape.id && t.problems.some(p => /left at 7/.test(p)), "an item already here is matched on its name and keeps its stock level");

    r = await post(a, { csv: CSV, apply: true });
    const done = await r.json();
    ok(r.status === 200 && done.added === 4 && done.updated === 1, "importing adds 4 and fills gaps on 1");
    const ply = await db.stockItem.findFirst({ where: { entityId: E, flexCode: "90001" }, include: { moves: true } });
    ok(ply?.name === "18mm Birch Ply 2440 x 1220" && ply.quantity === 12 && ply.unitCost === 48.5 && ply.section === "Sheet Wood" && ply.unit === "each", "a new item has Flex's name, stock, cost and group");
    ok(ply?.moves.length === 1 && ply.moves[0].change === 12 && /from Flex/.test(ply.moves[0].note ?? ""), "its Flex stock is logged as opening stock");
    const tape2 = await db.stockItem.findUnique({ where: { id: tape.id } });
    ok(tape2.quantity === 7 && tape2.unit === "rolls" && tape2.flexCode === "90007" && tape2.section === "Consumables" && tape2.unitCost === 5, "the existing item keeps its stock and unit, and gets the barcode, section and cost");

    r = await post(a, { csv: CSV });
    const again = await r.json();
    ok(again.summary.new === 0 && again.summary.update === 0 && again.rows.every(x => x.matchedOn === "flex"), "the same file again changes nothing, matching on the Flex barcode");
  } finally {
    if (made.entity) {
      await db.stockItem.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
  }
});
