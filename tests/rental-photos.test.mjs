import { run } from "./lib.mjs";

// Damage photos on rental kit (3 Dec 2026): taken when a unit's checked in damaged they go on the
// hire and on the repair it opened; more can be added on the repair. The rentals team only.
export default () => run("rental-photos", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const m = await login(member.email), f = await login(free.email), c = await login(client.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  // A 1×1 PNG
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  let entity = null;
  try {
    entity = await db.entity.create({ data: { name: "Rental photos co", shortName: "RP", slug: "rental-photos", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rental-photos/rentals";
    const spot = await json(await send(m, `${S}/products`, "POST", { name: "Photo spot", category: "Lighting", dayRate: 50, barcodes: "RPH-1\nRPH-2" }));
    const hire = await json(await send(m, `${S}/hires`, "POST", { title: "Photos test hire", outDate: "2099-08-01", returnDate: "2099-08-03", lines: [{ productId: spot.id, quantity: 2 }] }));
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" });
    const SC = `/api/rentals/hires/${hire.id}/scan`;
    for (const b of ["RPH-1", "RPH-2"]) await send(m, SC, "POST", { barcode: b, mode: "out" });
    await send(m, SC, "POST", { barcode: "RPH-1", mode: "in" });
    const hu = await db.rentalHireUnit.findFirst({ where: { hireId: hire.id, unit: { barcode: "RPH-1" } } });
    await send(m, `/api/rentals/hire-units/${hu.id}`, "PATCH", { condition: "damaged", note: "Cracked lens" });
    const repair = await db.rentalRepair.findFirst({ where: { unitId: hu.unitId, hireId: hire.id, status: "open" } });
    ok(!!repair, "checked in damaged opens a repair (as before)");

    // ── At check-in ──────────────────────────────────────────────────────────
    const P = "/api/rentals/photos";
    ok((await send(f, P, "POST", { hireUnitId: hu.id, photos: [{ name: "a.png", dataUrl: PNG }] })).status === 403, "a freelancer can't add photos");
    ok((await send(c, P, "POST", { hireUnitId: hu.id, photos: [{ name: "a.png", dataUrl: PNG }] })).status === 403, "nor can a client login");
    ok((await send(m, P, "POST", { hireUnitId: 999999, photos: [{ name: "a.png", dataUrl: PNG }] })).status === 404, "only a real check-in or repair");
    ok((await send(m, P, "POST", { hireUnitId: hu.id, photos: [{ name: "a.svg", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" }] })).status === 400, "photos are JPEG, PNG or WebP only");
    ok((await send(m, P, "POST", { hireUnitId: hu.id, photos: [] })).status === 400, "at least one photo");
    let r = await send(m, P, "POST", { hireUnitId: hu.id, caption: "Front", photos: [{ name: "front.png", dataUrl: PNG }, { name: "side.png", dataUrl: PNG }] });
    let j = await json(r);
    ok(r.status === 201 && j.photos.length === 2 && j.photos[0].caption === "Front" && j.photos[0].unit.barcode === "RPH-1", "photos of the damage are added at check-in");
    const rows = await db.rentalPhoto.findMany({ where: { hireUnitId: hu.id } });
    ok(rows.every(p => p.hireId === hire.id && p.repairId === repair.id && p.unitId === hu.unitId && p.entityId === entity.id), "they go on the hire, the repair it opened and the unit");

    // Seen on Warehouse, the hire and the repair
    const wh = await json(await m(`/api/rentals/hires/${hire.id}/warehouse`));
    ok(wh.hire.units.find(u => u.id === hu.id)?.photos.length === 2, "Warehouse shows them on the check-in");
    const h = await json(await m(`/api/rentals/hires/${hire.id}`));
    ok(h.photos.length === 2 && h.photos[0].unit.barcode === "RPH-1", "the hire shows them, with the unit");
    let reps = await json(await m(`${S}/repairs`));
    ok(reps.open.find(x => x.id === repair.id)?.photos.length === 2, "the repair shows them");

    // ── On the repair ────────────────────────────────────────────────────────
    r = await send(m, P, "POST", { repairId: repair.id, photos: [{ name: "inside.png", dataUrl: PNG }] });
    ok(r.status === 201 && (await json(r)).photos.length === 3, "more are added on the repair");
    ok((await db.rentalPhoto.findFirst({ where: { name: "inside.png" } })).hireId === hire.id, "…and go on the hire it came from too");
    // The cap
    const many = Array.from({ length: 6 }, (_, i) => ({ name: `m${i}.png`, dataUrl: PNG }));
    ok((await send(m, P, "POST", { repairId: repair.id, photos: [...many, ...many.slice(0, 1)] })).status === 400, "up to 6 at once");
    await send(m, P, "POST", { repairId: repair.id, photos: many });
    await send(m, P, "POST", { repairId: repair.id, photos: many.slice(0, 3) });
    ok((await db.rentalPhoto.count({ where: { repairId: repair.id } })) === 12 && (await send(m, P, "POST", { repairId: repair.id, photos: many.slice(0, 1) })).status === 400, "12 on a repair at most");

    // ── Seeing and deleting one ──────────────────────────────────────────────
    const one = rows[0];
    r = await m(`/api/rentals/photos/${one.id}`);
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/png") && (await r.arrayBuffer()).byteLength > 0, "a photo opens full size");
    ok((await f(`/api/rentals/photos/${one.id}`)).status === 403 && (await c(`/api/rentals/photos/${one.id}`)).status === 403, "freelancers and clients can't see them");
    ok((await send(f, `/api/rentals/photos/${one.id}`, "DELETE")).status === 403, "…or delete them");
    ok((await send(m, `/api/rentals/photos/${one.id}`, "DELETE")).status === 200 && !(await db.rentalPhoto.findUnique({ where: { id: one.id } })), "the team deletes one");
    ok((await m(`/api/rentals/photos/${one.id}`)).status === 404, "it's gone");

    // A hire's photos stay with the unit if the hire goes (they're the unit's history)
    const kept = await db.rentalPhoto.count({ where: { unitId: hu.unitId } });
    await db.rentalHire.update({ where: { id: hire.id }, data: { status: "cancelled" } });
    ok(kept > 0, "the unit keeps its photos");
  } finally {
    if (entity) {
      await db.rentalPhoto.deleteMany({ where: { entityId: entity.id } });
      await db.rentalRepair.deleteMany({ where: { entityId: entity.id } });
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(() => {});
    }
  }
});
