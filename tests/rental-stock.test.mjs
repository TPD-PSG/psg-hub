import { run } from "./lib.mjs";

// Stock locations and counts (3 Dec 2026): sites with set places (labels LOC-…), moving kit by
// scanning, and counts of a place, site, category or everything. A unit found somewhere else moves
// there (noted); units not found go on a review list and a lead decides which are lost.
export default () => run("rental-stock", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const m = await login(member.email), f = await login(free.email), c = await login(client.email), A = await login(admin.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  try {
    entity = await db.entity.create({ data: { name: "Rental stock co", shortName: "RST", slug: "rental-stock", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rental-stock/rentals";
    const spot = await json(await send(m, `${S}/products`, "POST", { name: "Stock spot", category: "Lighting", dayRate: 50, barcodes: "RST-1\nRST-2\nRST-3\nRST-4" }));
    const desk = await json(await send(m, `${S}/products`, "POST", { name: "Stock desk", category: "Sound", dayRate: 80, barcodes: "RSD-1" }));
    const caseP = await json(await send(m, `${S}/products`, "POST", { name: "Stock case", category: "Cases", barcodes: "RSC-1" }));
    await send(m, `/api/rentals/products/${caseP.id}`, "PATCH", { isCase: true });
    const unit = async b => db.rentalUnit.findFirst({ where: { barcode: b } });
    // An old typed shelf from before places
    await db.rentalUnit.update({ where: { id: (await unit("RST-4")).id }, data: { location: "Rack 9" } });

    // ── Sites and places ─────────────────────────────────────────────────────
    const L = `${S}/locations`;
    ok((await f(L)).status === 403 && (await c(L)).status === 403, "freelancers and client logins can't see locations");
    ok((await send(m, L, "POST", { name: "" })).status === 400, "a site needs a name");
    const main = await json(await send(m, L, "POST", { name: "Main warehouse", address: "Unit 4" }));
    ok(main.id && (await send(m, L, "POST", { name: "Main warehouse" })).status === 409, "sites are added; no two with one name");
    const store = await json(await send(m, L, "POST", { name: "Overflow store" }));
    let r = await send(m, L, "POST", { siteId: main.id, names: "Bay A · Shelf 1\nBay A · Shelf 2\n\nBay A · Shelf 1" });
    let j = await json(r);
    ok(r.status === 201 && j.added.length === 2 && /^LOC-\d{4,}$/.test(j.added[0].code), "places are added one a line (repeats skipped), each with a label code");
    const [a1, a2] = j.added;
    const s1 = (await json(await send(m, L, "POST", { siteId: store.id, names: ["Cage"] }))).added[0];
    let list = await json(await m(L));
    ok(list.sites.length === 2 && list.sites.find(x => x.id === main.id).locations.length === 2 && list.oldShelves.some(o => o.text === "Rack 9" && o.units === 1), "the list shows sites, their places and old typed shelves");
    ok(list.noPlace === 6, "and how many units have no place yet");

    // Old shelves become places
    r = await send(m, `${L}/old-shelves`, "POST", { siteId: store.id, texts: ["Rack 9"] });
    ok((await json(r)).units === 1 && (await unit("RST-4")).location === "Overflow store · Rack 9" && (await unit("RST-4")).locationId, "an old typed shelf becomes a place, and its units go in it");

    // A unit's place set on the kit page
    const u1 = await unit("RST-1");
    r = await send(m, `/api/rentals/units/${u1.id}`, "PATCH", { locationId: a1.id });
    ok(r.status === 200 && (await unit("RST-1")).location === "Main warehouse · Bay A · Shelf 1", "a unit is given a place; its shelf text follows");
    ok((await send(m, `/api/rentals/units/${u1.id}`, "PATCH", { locationId: 999999 })).status === 400, "only a real place");
    // Renaming follows through
    await send(m, `/api/rentals/locations/${a1.id}`, "PATCH", { name: "Bay A · Top" });
    ok((await unit("RST-1")).location === "Main warehouse · Bay A · Top", "renaming a place updates its units");
    await send(m, `/api/rentals/sites/${main.id}`, "PATCH", { name: "Main store" });
    ok((await unit("RST-1")).location === "Main store · Bay A · Top", "…and renaming a site does too");
    ok((await send(m, `/api/rentals/locations/${a1.id}`, "PATCH", { archived: true })).status === 400 && (await send(m, `/api/rentals/locations/${a1.id}`, "DELETE")).status === 400, "a place with kit in it can't be stopped or deleted");

    // Label QR
    r = await m(`/api/rentals/locations/${a1.id}/qr`);
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/png"), "each place has a QR label");
    ok((await f(`/api/rentals/locations/${a1.id}/qr`)).status === 403, "only the team can get labels");

    // ── Moving kit by scanning ───────────────────────────────────────────────
    const MV = `${S}/move`;
    r = await send(m, MV, "POST", { barcode: a2.code });
    ok((await json(r)).place?.id === a2.id, "scanning a place's label picks the place");
    ok((await send(m, MV, "POST", { barcode: "RST-2" })).status === 400, "kit needs a place to go to");
    // Pack a desk in the case, then move the case
    await send(m, `/api/rentals/units/${(await unit("RSD-1")).id}`, "PATCH", { case: "RSC-1" });
    r = await send(m, MV, "POST", { place: a2.id, barcode: "RSC-1" });
    j = await json(r);
    ok(r.status === 200 && j.moved === 2 && (await unit("RSD-1")).locationId === a2.id, "moving a case moves what's packed in it");
    await send(m, MV, "POST", { place: a2.id, barcode: "RST-2" });
    await send(m, MV, "POST", { place: a2.id, barcode: "RST-3" });
    ok((await send(m, MV, "POST", { place: a2.id, barcode: "NOPE-1" })).status === 404, "an unknown barcode says so");

    // ── A count of one place ─────────────────────────────────────────────────
    const C = `${S}/counts`;
    ok((await send(f, C, "POST", { scope: "all" })).status === 403, "a freelancer can't start a count");
    ok((await send(m, C, "POST", { scope: "location" })).status === 400 && (await send(m, C, "POST", { scope: "category", category: "Nothing" })).status === 400, "a count needs something to count");
    // Bay A · Shelf 2 should have RST-2, RST-3, RSC-1 and RSD-1. RST-3 goes out on a hire first.
    const hire = await json(await send(m, `${S}/hires`, "POST", { title: "Stock hire", outDate: "2099-01-01", returnDate: "2099-01-05", lines: [{ productId: spot.id, quantity: 1 }] }));
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed" });
    await send(m, `/api/rentals/hires/${hire.id}/scan`, "POST", { barcode: "RST-3", mode: "out" });
    const cnt = await json(await send(m, C, "POST", { scope: "location", locationId: a2.id, note: "Friday check" }));
    const CT = `/api/rentals/counts/${cnt.id}`;
    let v = await json(await m(CT));
    ok(v.progress.expected === 3 && v.away.some(x => x.barcode === "RST-3" && /Out on/.test(x.reason)), "kit out on a hire isn't expected on the shelf");
    // Scan the place label, then the case (and the desk in it), then a spot that the Hub had on Shelf 1
    r = await send(m, `${CT}/scan`, "POST", { barcode: a2.code });
    ok((await json(r)).place?.id === a2.id, "in a count, scanning a place's label says where you're counting");
    r = await send(m, `${CT}/scan`, "POST", { barcode: "RSC-1", place: a2.id });
    j = await json(r);
    ok(r.status === 200 && j.view.progress.found === 2, "a case counts what's packed in it");
    r = await send(m, `${CT}/scan`, "POST", { barcode: "RST-1", place: a2.id });
    j = await json(r);
    ok(j.moved === 1 && (await unit("RST-1")).locationId === a2.id && j.view.scans.find(s => s.barcode === "RST-1").movedFrom === "Bay A · Top", "a unit found somewhere else moves here, noted where it was");
    ok(j.view.scans.find(s => s.barcode === "RST-1").extra, "…and shows as not expected in this count");
    j = await json(await send(m, `${CT}/scan`, "POST", { barcode: "RST-1", place: a2.id }));
    ok(j.repeat === true, "scanning one twice says it's already counted");
    // Undo puts it back
    j = await json(await send(m, `${CT}/scan?unit=${(await unit("RST-1")).id}`, "DELETE"));
    ok((await unit("RST-1")).locationId === a1.id && !j.view.scans.some(s => s.barcode === "RST-1"), "taking a scan back puts the unit back where it was");
    // A lost unit turns up
    await db.rentalUnit.update({ where: { id: (await unit("RST-4")).id }, data: { status: "lost" } });
    j = await json(await send(m, `${CT}/scan`, "POST", { barcode: "RST-4", place: a2.id }));
    ok((await unit("RST-4")).status === "available" && j.notes.some(n => /marked lost/.test(n)), "a unit marked lost that turns up is back in stock, noted");

    // ── Review and close ─────────────────────────────────────────────────────
    v = await json(await m(CT));
    ok(v.missing.length === 1 && v.missing[0].barcode === "RST-2", "the one not found is on the review list");
    ok((await send(m, CT, "PATCH", { action: "close" })).status === 400, "can't close before counting's finished");
    await send(m, CT, "PATCH", { action: "finish" });
    ok((await send(m, `${CT}/scan`, "POST", { barcode: "RST-2", place: a2.id })).status === 400, "no scanning once counting's finished");
    const rst2 = (await unit("RST-2")).id;
    ok((await send(m, CT, "PATCH", { action: "close", decisions: { [rst2]: "lost" } })).status === 403, "only a lead closes the count");
    ok((await json(await m(CT))).isLead === false && (await json(await A(CT))).isLead === true, "the page knows who's a lead");
    ok(Array.isArray((await json(await m(C))).team) && (await json(await A(C))).isAdmin === true, "the counts list shows the company's team for choosing leads");
    r = await send(A, CT, "PATCH", { action: "close", decisions: { [rst2]: "lost" } });
    j = await json(r);
    ok(r.status === 200 && j.count.status === "closed" && (await unit("RST-2")).status === "lost", "the lead marks what's lost and the count closes");
    ok(j.result.missing[0].decision === "lost" && j.result.expected === 3, "the closed count keeps what was decided");
    list = await json(await m(C));
    ok(list.counts.find(x => x.id === cnt.id)?.lost === 1, "the counts list shows the result");

    // Left as they are
    const c2 = await json(await send(m, C, "POST", { scope: "category", category: "Sound" }));
    await send(m, `/api/rentals/counts/${c2.id}`, "PATCH", { action: "finish" });
    r = await send(A, `/api/rentals/counts/${c2.id}`, "PATCH", { action: "close", decisions: {} });
    ok((await json(r)).result.missing.length === 1 && (await unit("RSD-1")).status === "available", "missing units left alone keep their status");

    // Site scope and cancelling
    const c3 = await json(await send(m, C, "POST", { scope: "site", siteId: store.id }));
    v = await json(await m(`/api/rentals/counts/${c3.id}`));
    ok(v.progress.expected === 0 && v.count.title === "Overflow store", "a site count covers its places");
    ok((await send(f, `/api/rentals/counts/${c3.id}`, "PATCH", { action: "cancel" })).status === 403, "a freelancer can't touch a count");
    ok((await json(await send(m, `/api/rentals/counts/${c3.id}`, "PATCH", { action: "cancel" }))).count.status === "cancelled", "whoever started it can cancel it");

    // A place in a past count stays on record
    await send(m, MV, "POST", { place: s1.id, barcode: "RST-1" });
    await send(m, MV, "POST", { place: s1.id, barcode: "RST-1" });
    await send(m, MV, "POST", { place: a2.id, barcode: "RST-1" });
    ok((await send(m, `/api/rentals/locations/${s1.id}`, "DELETE")).status === 200, "an empty place with no counts can be deleted");
    ok((await send(m, `/api/rentals/sites/${main.id}`, "DELETE")).status === 400, "a site with kit stays");
  } finally {
    if (entity) {
      await db.rentalCount.deleteMany({ where: { entityId: entity.id } });
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.rentalSite.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(() => {});
    }
  }
});
