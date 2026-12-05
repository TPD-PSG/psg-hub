import { run } from "./lib.mjs";

// Rental accessories (5 Dec 2026): a product's accessories are other kit that goes out with it.
// Adding the product adds them under it, so many per unit, free; they're held like any kit.
export default () => run("rental-accessories", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = [];
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const A = await import("../lib/rentalAccessories.ts");
    const accOf = pid => (pid === 1 ? [{ productId: 2, quantity: 1 }, { productId: 3, quantity: 2 }] : []);
    let ls = A.addWithAccessories([], 1, 2, accOf);
    ok(JSON.stringify(ls.map(l => [l.productId, l.quantity, l.accessoryOf ?? null, l.unitPrice ?? null])) === "[[1,2,null,null],[2,2,1,0],[3,4,1,0]]", "adding 2 machines adds 2 leads and 4 fluids under them, free");
    ls = A.addWithAccessories(ls, 1, 1, accOf);
    ok(ls.length === 3 && ls[0].quantity === 3 && ls[1].quantity === 3 && ls[2].quantity === 6, "adding another grows the machine and its accessories");
    ls = A.setMainQuantity(ls, 0, 1, accOf);
    ok(ls[1].quantity === 1 && ls[2].quantity === 2, "changing the machine's quantity resizes its accessories");
    ls = A.setMainQuantity(ls, 2, 5, accOf);
    ok(ls[2].quantity === 5 && ls[0].quantity === 1, "an accessory's own quantity can be changed on its own");
    ok(A.removeLine(ls, 1).length === 2, "an accessory can be removed on its own");
    ok(A.removeLine(ls, 0).length === 0, "removing the machine removes its accessories");
    const mixed = [{ productId: 3, quantity: 1, accessoryOf: 1 }, { productId: 9, quantity: 1 }, { productId: 1, quantity: 1 }];
    ok(A.displayOrder(mixed).map(o => `${o.line.productId}${o.under ? "u" : ""}`).join() === "9,1,3u", "accessories show straight under their product");
    ok(JSON.stringify(A.withItsAccessories(mixed, 2)) === "[2,0]", "a product moves with its accessories");

    // ── Set up and use ───────────────────────────────────────────────────────
    const space = await db.entity.create({ data: { name: "Accessories test co", shortName: "AX", slug: "acc-test", hasSpace: true, spaceKind: "rentals" } });
    made.push(space.id);
    const other = await db.entity.create({ data: { name: "Accessories other co", slug: "acc-other", hasSpace: true, spaceKind: "rentals" } });
    made.push(other.id);
    const S = "/api/spaces/acc-test/rentals";
    const fog = await json(await send(m, `${S}/products`, "POST", { name: "Cloud 9X IP", category: "Effects", dayRate: 40, count: 2 }));
    const lead = await json(await send(m, `${S}/products`, "POST", { name: "DMX lead 3m", category: "Cable", dayRate: 2, count: 2 }));
    const fluid = await json(await send(m, `${S}/products`, "POST", { name: "Fog fluid 5L", category: "Consumables", dayRate: 10, count: 6 }));
    const elsewhere = await db.rentalProduct.create({ data: { entityId: other.id, name: "Not ours" } });
    const P = `/api/rentals/products/${fog.id}/accessories`;
    ok((await send(f, P, "PUT", { accessories: [] })).status === 403, "a freelancer can't set accessories");
    ok((await send(m, P, "PUT", { accessories: [{ productId: fog.id }] })).status === 400, "a product can't be its own accessory");
    ok((await send(m, P, "PUT", { accessories: [{ productId: elsewhere.id }] })).status === 400, "an accessory has to be in the same kit");
    ok((await send(m, P, "PUT", { accessories: [{ productId: lead.id, quantity: 0 }] })).status === 400, "accessories are 1 or more per unit");
    let r = await send(m, P, "PUT", { accessories: [{ productId: lead.id, quantity: 1 }, { productId: fluid.id, quantity: 2 }] });
    let d = await json(r);
    ok(r.status === 200 && d.accessories.map(a => `${a.accessory.name}×${a.quantity}`).join() === "DMX lead 3m×1,Fog fluid 5L×2", "accessories saved with how many per unit");
    const detail = await json(await m(`/api/rentals/products/${lead.id}`));
    ok(detail.accessoryOf?.[0]?.product?.id === fog.id, "an accessory knows what it goes with");
    const list = await json(await m(S));
    ok(JSON.stringify(list.products.find(p => p.id === fog.id)?.accessories) === JSON.stringify([{ productId: lead.id, quantity: 1 }, { productId: fluid.id, quantity: 2 }]), "the kit list carries each product's accessories for the picker");

    // A hire with the machine and its accessories: the accessories cost nothing but are held
    r = await send(m, `${S}/hires`, "POST", { title: "Fog test", outDate: "2099-05-01", returnDate: "2099-05-02", 
      lines: [{ productId: fog.id, quantity: 2 }, { productId: lead.id, quantity: 2, accessoryOf: fog.id, unitPrice: 99 }, { productId: fluid.id, quantity: 4, accessoryOf: fog.id }] });
    const h = await json(r);
    ok(r.status === 201 && h.lines.filter(l => l.accessoryOf === fog.id).length === 2, "a hire keeps which lines are accessories");
    ok(h.lines.filter(l => l.accessoryOf != null).every(l => l.unitPrice === 0), "accessories are always free, whatever price is sent");
    ok(h.totals.kit === 160, `only the machine is charged (2 × £40 × 2 days = £160, got £${h.totals.kit})`);
    const avail = await json(await m(`${S}/availability?from=2099-05-01&to=2099-05-02`));
    const pen = id => avail.products.find(p => p.id === id)?.pencilled;
    ok(pen(fluid.id) === 4 && pen(lead.id) === 2, `accessories on a quote are pencilled in like any kit (fluid ${pen(fluid.id)}, leads ${pen(lead.id)})`);
    r = await send(m, `/api/rentals/hires/${h.id}/duplicate`, "POST", { outDate: "2099-06-01" });
    if (r.status === 201) { const copy = await json(r); ok(copy.lines?.filter(l => l.accessoryOf === fog.id).length === 2, "a copied hire keeps its accessories"); }
    ok((await send(m, `${S}/hires`, "POST", { title: "X", outDate: "2099-05-01", returnDate: "2099-05-02", lines: [{ productId: lead.id, quantity: 1, accessoryOf: "x" }] })).status === 400, "an accessory line needs the product it goes with");
  } finally {
    for (const id of made) {
      await db.rentalHire.deleteMany({ where: { entityId: id } });
      await db.rentalProduct.deleteMany({ where: { entityId: id } });
      await db.entity.delete({ where: { id } });
    }
  }
});
