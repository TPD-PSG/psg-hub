import { run } from "./lib.mjs";

// The kit picker on sales quotes (5 Dec 2026): PSG Rentals hire kit (day/week rates for the days
// typed, accessories free under it) and the quote company's own stock (cost + markup).
export default () => run("sales-kit-picker", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , , admin] = users;
  const m = await login(admin.email), f = await login(free.email);
  const made = [];
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const K = await import("../lib/salesKit.ts");
    const fog = { id: 1, name: "Cloud 9X IP", dayRate: 40, weekRate: 120, accessories: [{ productId: 2, quantity: 1 }, { productId: 3, quantity: 2 }, { productId: 99, quantity: 1 }] };
    const names = { 2: "DMX lead 3m", 3: "Fog fluid 5L" };
    let ls = K.hireKitLines(fog, 2, 3, id => names[id] ?? null, "Effects");
    ok(ls[0].description === "Cloud 9X IP (hire, 3 days)" && ls[0].quantity === 2 && ls[0].unitPrice === 120 && ls[0].unitCost === 0, "hire kit is priced at its rates for the days (3 × £40 = £120 each)");
    ok(K.hireKitLines(fog, 1, 7, () => null, "")[0].unitPrice === 120, "a full week costs the week rate");
    ok(K.hireKitLines(fog, 1, 10, () => null, "")[0].unitPrice === 240, "a week and 3 days: £120 + min(3 × £40, £120)");
    ok(ls.length === 3 && ls[1].description === "+ DMX lead 3m, included" && ls[1].quantity === 2 && ls[2].quantity === 4, "accessories come under it, so many per unit");
    ok(ls.slice(1).every(l => l.unitPrice === 0 && l.hidePrice && l.section === "Effects"), "accessories are free, priceless on the PDF, in the same item");
    ok(K.hireKitLines({ id: 5, name: "No rate", dayRate: null, weekRate: null }, 1, 2, () => null, "")[0].unitPrice === 0, "kit with no rate goes on at £0 to be priced");
    ok(K.hireKitLines(fog, 1, 0, () => null, "")[0].description.endsWith("(hire, 1 day)"), "days are at least 1");
    const st = K.stockLine({ id: 7, name: "Ply 18mm", unit: "sheets", unitCost: 40 }, 6, 30, "Set");
    ok(st.description === "Ply 18mm" && st.quantity === 6 && st.unit === "sheets" && st.unitCost === 40 && st.unitPrice === 52 && st.kind === "material", "stock is our cost, priced at cost + markup, as a material");
    ok(K.stockLine({ id: 8, name: "Mystery", unit: "", unitCost: null }, 1, 30, "").unitPrice === 0, "stock with no cost goes on at £0");

    // ── The list the picker loads ────────────────────────────────────────────
    const rent = await db.entity.create({ data: { name: "Sales kit rentals co", slug: "skp-rent", hasSpace: true, spaceKind: "rentals" } });
    made.push(rent.id);
    const shop = await db.entity.create({ data: { name: "Sales kit workshop co", slug: "skp-shop", hasSpace: true, spaceKind: "workshop" } });
    made.push(shop.id);
    const main = await db.rentalProduct.create({ data: { entityId: rent.id, name: "SKP smoke machine", category: "Effects", dayRate: 40 } });
    const acc = await db.rentalProduct.create({ data: { entityId: rent.id, name: "SKP fluid", category: "Consumables" } });
    await db.rentalProduct.create({ data: { entityId: rent.id, name: "SKP retired", archived: true } });
    await db.rentalAccessory.create({ data: { productId: main.id, accessoryId: acc.id, quantity: 2 } });
    await db.rentalUnit.createMany({ data: [{ productId: main.id, barcode: "SKP-1" }, { productId: main.id, barcode: "SKP-2", status: "repair" }] });
    await db.stockItem.create({ data: { entityId: shop.id, name: "SKP ply", unit: "sheets", quantity: 12, unitCost: 40, section: "Sheet" } });

    ok((await f("/api/quotes/kit")).status === 403, "a freelancer can't load it");
    let d = await (await m(`/api/quotes/kit?entityId=${shop.id}`)).json();
    const co = d.hire.find(c => c.company === "Sales kit rentals co");
    const sm = co?.products.find(p => p.id === main.id);
    ok(!!sm && sm.dayRate === 40 && sm.inService === 1, "hire kit comes with its rates and units in service");
    ok(JSON.stringify(sm?.accessories) === JSON.stringify([{ productId: acc.id, quantity: 2 }]), "hire kit comes with its accessories");
    ok(!co.products.some(p => p.name === "SKP retired"), "archived kit is left out");
    ok(d.stock.length === 1 && d.stock[0].name === "SKP ply" && d.stock[0].quantity === 12, "the quote company's stock comes too");
    d = await (await m("/api/quotes/kit")).json();
    ok(Array.isArray(d.stock) && d.stock.length === 0, "no company chosen: no stock");
  } finally {
    for (const id of made) {
      await db.rentalProduct.deleteMany({ where: { entityId: id } });
      await db.stockItem.deleteMany({ where: { entityId: id } });
      await db.entity.delete({ where: { id } });
    }
  }
});
