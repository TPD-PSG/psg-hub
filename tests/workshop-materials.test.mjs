import { run } from "./lib.mjs";
import { readMaterialTypes, materialTypesOf, isMaterialsSupplier, WORKSHOP_POSTCODE } from "../lib/workshopMaterialsCore.ts";

// Workshop Stoke materials suppliers (14 Dec 2026). The workshop's and suppliers' locations are put
// in the saved postcode table first, so nothing is looked up outside.
export default () => run("workshop-materials", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  ok(readMaterialTypes("Paint, steel, nonsense") === "steel,paint" && readMaterialTypes([]) === null, "material kinds are tidied, in order");
  ok(materialTypesOf("timber,zz").join() === "timber" && isMaterialsSupplier({ category: "other", materialTypes: "foam" }) && !isMaterialsSupplier({ category: "other" }), "who counts as a materials supplier");

  const tag = Date.now().toString(36).slice(-4).toUpperCase().replace(/[^A-Z]/g, "Q");
  const near = `ZZ1 1${tag.slice(0, 2)}`, far = `ZZ2 1${tag.slice(0, 2)}`;
  const had = await db.postcodeGeo.findUnique({ where: { postcode: WORKSHOP_POSTCODE } });
  const made = [];
  try {
    await db.postcodeGeo.upsert({ where: { postcode: WORKSHOP_POSTCODE }, create: { postcode: WORKSHOP_POSTCODE, lat: 52.995, lng: -2.183 }, update: {} });
    await db.postcodeGeo.upsert({ where: { postcode: near }, create: { postcode: near, lat: 53.02, lng: -2.17 }, update: {} });
    await db.postcodeGeo.upsert({ where: { postcode: far }, create: { postcode: far, lat: 53.48, lng: -2.24 }, update: {} });
    const a = await login(admin.email);
    let r = await a("/api/suppliers", { method: "POST", body: JSON.stringify({ name: `ZZ Far Steel ${tag}`, category: "materials", address: `1 Road, Manchester ${far}`, materialTypes: ["steel"], deliveryNote: "Two days" }) });
    made.push((await r.json()).id);
    r = await a("/api/suppliers", { method: "POST", body: JSON.stringify({ name: `ZZ Near Timber ${tag}`, category: "materials", address: `2 Road, Stoke ${near}`, materialTypes: "timber, steel" }) });
    made.push((await r.json()).id);
    const s = await db.supplier.findUnique({ where: { id: made[0] } });
    ok(s.materialTypes === "steel" && s.deliveryNote === "Two days", "what they sell and how they deliver are saved");
    let j = await (await a("/api/suppliers/materials?type=steel")).json();
    const mine = j.suppliers.filter(x => made.includes(x.id));
    ok(mine.length === 2 && mine[0].id === made[1] && mine[0].miles < 3 && mine[1].miles > 25, "steel suppliers, nearest the workshop first");
    j = await (await a("/api/suppliers/materials?type=timber")).json();
    ok(j.suppliers.some(x => x.id === made[1]) && !j.suppliers.some(x => x.id === made[0]), "filtered by what they sell");
    r = await a(`/api/suppliers/${made[0]}`, { method: "PUT", body: JSON.stringify({ name: `ZZ Far Steel ${tag}`, category: "materials", address: `1 Road, Manchester ${far}` }) });
    const s2 = await db.supplier.findUnique({ where: { id: made[0] } });
    ok(r.ok && s2.materialTypes === "steel", "an edit that doesn't send them leaves them alone");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    for (const id of made) if (id) await db.supplier.delete({ where: { id } }).catch(() => {});
    await db.postcodeGeo.deleteMany({ where: { postcode: { in: [near, far] } } }).catch(() => {});
    if (!had) await db.postcodeGeo.deleteMany({ where: { postcode: WORKSHOP_POSTCODE } }).catch(() => {});
  }
});
