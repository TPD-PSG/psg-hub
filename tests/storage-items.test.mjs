import ExcelJS from "exceljs";
import { run } from "./lib.mjs";
import { checkInBlock, highUnitBlock, nextItemCode, parseCsv, parseItem, readLoadList, sizeText, whereText } from "../lib/storageItemsCore.ts";

// Storage, stage 4 (9 Dec 2026): client items. Check-in (blocked until the deposit clears; the first
// item makes the booking live), QR codes for good, high units, photos, imports (Excel/CSV, a TWS build,
// Rentals), loading out and back, item requests from the client login, and the container page.
// Uses its own ZI- spaces, a ZI client, a ZI build and a ZI Rentals product, all removed at the end.
export default () => run("storage-items", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const D = s => new Date(`${s}T00:00:00Z`);
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  // ── The rules ───────────────────────────────────────────────────────────
  ok(nextItemCode([]) === "SB-0001" && nextItemCode(["SB-0009", "SB-0041", "RX123"]) === "SB-0042", "item codes run SB-0001 on, never reused");
  let threw = ""; try { parseItem({ name: "Wall", condition: "damaged" }); } catch (e) { threw = e.message; }
  ok(/marks or damage/.test(threw), "a damaged item needs a note saying what");
  const p = parseItem({ name: " Truck 2 wall ", kind: "scenery", quantity: "2", lengthMm: "2400", weightKg: "35.5", value: "£1,200", highUnitOk: true });
  ok(p.name === "Truck 2 wall" && p.quantity === 2 && p.lengthMm === 2400 && p.weightKg === 35.5 && p.value === 1200 && p.highUnitOk && p.condition === "good", "an item's details are tidied (quantity, mm, kg, £)");
  ok(sizeText({ lengthMm: 2400, widthMm: 1200, heightMm: null, weightKg: 35.5 }) === "2400 × 1200 mm · 35.5 kg", "size and weight as one line");
  ok(highUnitBlock({ code: "C05", stackedOnId: 3 }, false) && !highUnitBlock({ code: "C05", stackedOnId: 3 }, true) && !highUnitBlock({ code: "C01", stackedOnId: null }, false), "the top of a double stack only takes items OK for a high unit");
  ok(/deposit has cleared/.test(checkInBlock({ status: "confirmed", startDate: D("2099-01-01"), depositWeeks: 8, depositClearedAt: null }) ?? "") && !checkInBlock({ status: "confirmed", startDate: D("2099-01-01"), depositWeeks: 8, depositClearedAt: D("2098-12-30") }) && /Confirm/.test(checkInBlock({ status: "quote", startDate: D("2099-01-01"), depositWeeks: 8, depositClearedAt: null }) ?? ""), "items can't go in before the deposit clears, or before it's confirmed");
  const list = readLoadList(parseCsv('Piece No,Description,Type,Qty,Weight (kg),Notes\r\nA1,"Flats 8×4, painted",Scenery,6,20,\r\nA2,Prop skip,props,,,"kitchen, 34 pieces"\r\n,,,,,\r\nA3,,Scenery,1,,\r\n'));
  ok(!("error" in list) && list.rows.length === 3 && list.rows[0].item.name === "Flats 8×4, painted" && list.rows[0].item.quantity === 6 && list.rows[0].item.clientRef === "A1" && list.rows[0].item.weightKg === 20 && list.rows[1].item.kind === "props" && list.rows[1].item.quantity === 1 && list.rows[1].item.condition === "unchecked" && /name/.test(list.rows[2].error ?? ""), "a CSV load list: headings matched, quotes kept, a row without a name flagged");
  ok("error" in readLoadList([["Foo", "Bar"], ["1", "2"]]), "a list without an Item/Name/Description heading is turned back");
  // Merchandise and a type typed in by hand (14 Dec 2026)
  ok(parseItem({ name: "Programmes", kind: "merch" }).kind === "merch" && parseItem({ name: "Mugs", kind: "Merchandise" }).kind === "merch", "Merchandise is a type (by its key or its name)");
  ok(parseItem({ name: "Decks", kind: "  Rostra   decks " }).kind === "Rostra decks" && parseItem({ name: "X", kind: "" }).kind === "other" && parseItem({ name: "Y", kind: "x".repeat(60) }).kind.length === 40, "a type typed in by hand is kept, tidied and cut to 40 letters");
  const ml = readLoadList([["Item", "Type"], ["Tour T-shirts", "Merch"], ["Cases", "Flight cases"]]);
  ok(!("error" in ml) && ml.rows[0].item.kind === "merch" && ml.rows[1].item.kind === "Flight cases", "a load list's merch rows are Merchandise, and its own types are kept");
  ok(whereText({ space: { code: "C01" }, position: "Back left", status: "in" }) === "C01 · Back left" && whereText({ space: { code: "C01" }, position: null, status: "out" }) === "Out", "where an item is, as one line");

  // ── The API ─────────────────────────────────────────────────────────────
  const A = await login(admin.email);
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const clientWas = (await db.user.findUnique({ where: { id: client.id }, select: { clientId: true } })).clientId;
  const made = { spaces: [], bookings: [], invoices: [], client: null, job: null, product: null, entity: null };
  const post = (as, url, body) => as(url, { method: "POST", body: JSON.stringify(body) });
  const book = async (as, body) => { const j = await json(await post(as, "/api/storage/bookings", body)); if (j.booking) made.bookings.push(j.booking.id); return j.booking; };
  const act = async (as, id, body) => { const r = await post(as, `/api/storage/bookings/${id}/action`, body); const j = await json(r); if (j.booking?.depositInvoice) made.invoices.push(j.booking.depositInvoice.id); return { r, j }; };
  try {
    made.client = await db.client.create({ data: { name: "ZI Items Client", type: "other" } });
    for (const [code, kind] of [["ZI-1", "container40"], ["ZI-2", "container20"], ["ZI-3", "container20"]]) made.spaces.push((await db.storageSpace.create({ data: { code, kind, x: 10, y: 10 } })).id);
    const [s40, s20, sTop] = made.spaces;
    await db.storageSpace.update({ where: { id: sTop }, data: { stackedOnId: s20 } }); // ZI-3 sits on ZI-2: a high unit
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M = await login(member.email);

    const b = await book(M, { clientId: made.client.id, startDate: "2099-05-04", depositWeeks: 8, unloadStaff: 0, loadOutStaff: 0, spaces: [{ spaceId: s40, weeklyRate: 90 }, { spaceId: s20, weeklyRate: 50 }, { spaceId: sTop, weeklyRate: 50 }] });
    let r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Truck 1 wall", spaceId: s40 });
    ok(r.status === 409, "nothing can be checked in before the booking is confirmed");
    await act(M, b.id, { action: "confirm" });
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Truck 1 wall", spaceId: s40 });
    ok(r.status === 409 && /deposit has cleared/.test((await json(r)).error), "check-in is blocked until the deposit clears");
    await act(A, b.id, { action: "depositCleared", date: "2099-04-30" });

    // Check in by hand, with a photo
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Truck 1 wall", kind: "scenery", spaceId: s40, position: "Back left", condition: "marked", conditionNote: "Scuff on edge", clientRef: "T1", photos: [{ name: "wall.png", dataUrl: PNG }] });
    let j = await json(r);
    const wall = j.items?.find(i => i.name === "Truck 1 wall");
    ok(r.status === 201 && /^SB-\d{4}$/.test(wall?.code ?? "") && wall.photos.length === 1 && wall.space.code === "ZI-1" && wall.position === "Back left", "an item checks in with its code, photo, space and position");
    ok((await db.storageBooking.findUnique({ where: { id: b.id } })).status === "live", "the first item in makes the booking live");
    ok(j.moves.length === 1 && j.moves[0].direction === "in" && !j.moves[0].finishedAt && j.moves[0].items.length === 1, "it goes on today's check-in");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Staircase", spaceId: s40 });
    j = await json(r);
    ok(j.moves.length === 1 && j.moves[0].items.length === 2, "more items join the same check-in");
    const stairs = j.items.find(i => i.name === "Staircase");
    ok(stairs && stairs.code !== wall.code, "every item gets its own code");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Cloth", spaceId: sTop });
    ok(r.status === 400 && /high unit/.test((await json(r)).error), "the top of a double stack turns away items not OK for a high unit");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Cloth", spaceId: sTop, highUnitOk: true, kind: "soft" });
    ok(r.status === 201, "an item OK for a high unit goes in the top box");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Box" });
    ok(r.status === 400 && /Pick which space/.test((await json(r)).error), "with more than one space, staff pick which");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Box", spaceId: s40, photos: [{ name: "x.gif", dataUrl: "data:image/gif;base64,R0lGOD" }] });
    ok(r.status === 400 && !(await db.storageItem.findFirst({ where: { bookingId: b.id, name: "Box" } })), "a bad photo is turned away before the item is made");

    // The item by its code (the QR label), and changing it
    j = await json(await M(`/api/storage/items/${wall.code}`));
    ok(j.item?.id === wall.id && j.moves.length === 1 && j.spaces.length === 3, "the QR code opens the item, with its history");
    ok((await json(await M(`/api/storage/items/${wall.code.toLowerCase()}`))).item?.id === wall.id, "a code typed in lower case still finds it");
    r = await M(`/api/storage/items/${wall.id}`, { method: "PATCH", body: JSON.stringify({ spaceId: sTop }) });
    ok(r.status === 400 && /high unit/.test((await json(r)).error), "moving an item to a high unit checks it's OK there");
    r = await M(`/api/storage/items/${wall.id}`, { method: "PATCH", body: JSON.stringify({ position: "Middle", condition: "good" }) });
    ok(r.status === 200 && (await json(r)).item.position === "Middle", "staff change an item's details");
    r = await post(M, `/api/storage/items/${wall.id}/photos`, { photos: Array(6).fill({ name: "p.png", dataUrl: PNG }) });
    ok(r.status === 400 && /6 photos/.test((await json(r)).error), "6 photos at most on an item");
    const photoId = (await db.storageItemPhoto.findFirst({ where: { itemId: wall.id } })).id;
    r = await M(`/api/storage/item-photos/${photoId}`);
    ok(r.status === 200 && /image\/png/.test(r.headers.get("content-type") ?? ""), "staff see an item's photo");

    // Imports: a load list (Excel), a TWS build, Rentals kit
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Load list");
    ws.addRows([["Item", "Type", "Qty", "L", "W", "H", "Weight"], ["Flats 8x4", "Scenery", 6, 2400, 1200, 75, 20], ["Kitchen props skip", "Props", 1, "", "", "", ""]]);
    const xlsx = `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${Buffer.from(await wb.xlsx.writeBuffer()).toString("base64")}`;
    j = await json(await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "file", name: "load.xlsx", dataUrl: xlsx }));
    ok(j.rows?.length === 2 && j.rows[0].item.quantity === 6 && j.rows[0].item.lengthMm === 2400 && j.rows[1].item.kind === "props", "an Excel load list is read into rows to check (nothing saved yet)");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { rows: j.rows.map(x => x.item), spaceId: s40, source: "excel" });
    j = await json(r);
    ok(r.status === 201 && j.made.length === 2 && j.items.filter(i => i.source === "excel").length === 2 && j.items.find(i => i.name === "Flats 8x4").condition === "unchecked", "the checked rows go in, marked not checked yet");
    r = await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "file", name: "notes.txt", dataUrl: "data:text/plain;base64,aGVsbG8=" });
    ok(r.status === 400, "only Excel or CSV files are read");

    made.entity = await db.entity.create({ data: { name: "ZI Storage Test Entity" } });
    const entity = made.entity;
    made.job = await db.job.create({ data: { number: "ZI-TEST-J1", title: "ZI build", jobType: "workshop", clientId: made.client.id } });
    await db.storedPiece.createMany({ data: [{ entityId: entity.id, jobId: made.job.id, name: "Truck 3", lengthMm: 3000, weightKg: 150 }, { entityId: entity.id, jobId: made.job.id, name: "Portal", quantity: 2 }, { entityId: entity.id, jobId: made.job.id, name: "Old piece", outAt: new Date() }] });
    j = await json(await M(`/api/storage/bookings/${b.id}/items/import`));
    const tj = j.jobs?.find(x => x.id === made.job.id);
    ok(tj?.pieces === 2 && tj.theirs && j.jobs[0].theirs, "TWS builds with pieces in store are listed, this client's first");
    r = await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "tws", jobId: made.job.id, spaceId: s20 });
    j = await json(r);
    const truck = j.items?.find(i => i.name === "Truck 3");
    ok(r.status === 201 && j.made.length === 2 && truck?.source === "tws" && truck.lengthMm === 3000 && truck.weightKg === 150 && !!truck.storedPieceId, "a TWS build's pieces in store come over with sizes and weights");
    r = await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "tws", jobId: made.job.id, spaceId: s20 });
    ok(r.status === 400 && /already in storage/.test((await json(r)).error), "the same build isn't copied twice");

    made.product = await db.rentalProduct.create({ data: { entityId: entity.id, name: "ZI Lantern", units: { create: [{ barcode: "ZI-RENT-1" }, { barcode: "ZI-RENT-2" }] } } });
    r = await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "rentals", barcodes: ["ZI-RENT-1", "ZI-RENT-2", "ZI-NOPE"], spaceId: s40 });
    ok(r.status === 400 && /ZI-NOPE/.test((await json(r)).error), "unknown barcodes are named and nothing goes in");
    r = await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "rentals", barcodes: ["ZI-RENT-1", "ZI-RENT-2"], spaceId: s40 });
    j = await json(r);
    ok(r.status === 201 && j.items.some(i => i.code === "ZI-RENT-1" && i.name === "ZI Lantern" && i.kind === "kit"), "Rentals kit keeps its own barcode as its code");
    ok((await post(M, `/api/storage/bookings/${b.id}/items/import`, { kind: "rentals", barcodes: ["ZI-RENT-1"], spaceId: s40 })).status === 400, "a Rentals unit can't be in storage twice");

    // Finish the check-in
    const inMove = j.moves.find(m => m.direction === "in" && !m.finishedAt);
    r = await post(M, `/api/storage/bookings/${b.id}/moves`, { action: "finish", moveId: inMove.id, staff: 2, hours: 3, signedBy: "Driver", sendClient: true });
    j = await json(r);
    ok(r.status === 200 && j.moves.find(m => m.id === inMove.id).finishedAt && j.moves.find(m => m.id === inMove.id).staff === 2, "a check-in is finished with its staff and hours");
    ok((await post(M, `/api/storage/bookings/${b.id}/moves`, { action: "finish", moveId: inMove.id })).status === 409, "a check-in isn't finished twice");
    r = await post(M, `/api/storage/bookings/${b.id}/items`, { name: "Late box", spaceId: s40 });
    j = await json(r);
    ok(j.moves.filter(m => m.direction === "in").length === 2, "items in after that start a new check-in");

    // The container page
    j = await json(await M(`/api/storage/spaces/${s40}/contents`));
    ok(j.space?.code === "ZI-1" && j.bookings.length === 1 && j.items.some(i => i.code === wall.code) && !j.items.some(i => i.name === "Truck 3") && j.moves.length >= 2, "a container's page lists what's in it, its booking and the moves");

    // The client asks for items out; staff load them out against the request; they come back
    await db.user.update({ where: { id: client.id }, data: { clientId: made.client.id } });
    const C = await login(client.email);
    j = await json(await C("/api/my-storage"));
    const mine = j.storage?.find(x => x.id === b.id);
    ok(mine?.items.length >= 8 && mine.items.every(i => !("value" in i)), "the client sees their items (nothing internal)");
    ok((await C(`/api/my-storage/photos/${photoId}`)).status === 200, "the client sees their item photos");
    r = await post(C, `/api/my-storage/${b.id}/items`, { itemIds: [wall.id, stairs.id], wantedOn: "2000-01-01" });
    ok(r.status === 400, "a request can't be for a day gone");
    r = await post(C, `/api/my-storage/${b.id}/items`, { itemIds: [wall.id, stairs.id], wantedOn: "2099-06-01", note: "For the tour" });
    ok(r.status === 201, "the client asks for items out on a day");
    ok((await db.notification.count({ where: { title: `Items wanted out: ${b.number}` } })) > 0, "the storage team hears about it");
    j = await json(await M("/api/storage/requests"));
    const req = j.open?.find(x => x.bookingId === b.id);
    ok(req?.items.length === 2 && req.requestedBy.includes("ZI Items Client"), "staff see the open request");
    r = await post(M, `/api/storage/bookings/${b.id}/moves`, { action: "out", itemIds: [wall.id, stairs.id], date: "2099-06-01", staff: 2, hours: 2.5, signedBy: "Client's driver", requestId: req.id });
    j = await json(r);
    ok(r.status === 201 && j.items.find(i => i.id === wall.id).status === "out" && j.requests.find(x => x.id === req.id).status === "done", "loading out logs staff and hours, marks the items out and the request done");
    ok((await post(M, `/api/storage/bookings/${b.id}/moves`, { action: "out", itemIds: [wall.id] })).status === 400, "an item that's out can't go out again");
    ok((await json(await M(`/api/storage/spaces/${s40}/contents`))).items.every(i => i.id !== wall.id), "items out leave the container's list");
    r = await post(M, `/api/storage/bookings/${b.id}/moves`, { action: "back", itemIds: [wall.id], staff: 1, hours: 1, conditions: { [wall.id]: "damaged" } });
    j = await json(r);
    ok(r.status === 201 && j.items.find(i => i.id === wall.id).status === "in" && j.items.find(i => i.id === wall.id).condition === "damaged", "items come back with their condition checked");
    ok((await M(`/api/storage/items/${stairs.id}`, { method: "DELETE" })).status === 403, "staff can't delete items (admins only)");
    ok((await M(`/api/storage/bookings/${b.id}/items`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemIds: [wall.id] }) })).status === 403, "staff can't delete ticked items either");
    // …unless ticked "Can delete storage items" in Admin › Users (15 Dec 2026)
    const was = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
    const p0 = was ? JSON.parse(was) : { modules: ["storage"], allProductions: true };
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ ...p0, modules: [...new Set([...(p0.modules ?? []), "storage"])], storageDelete: true }) } });
    const M2 = await login(member.email);
    ok((await json(await M2(`/api/storage/bookings/${b.id}/items`))).canDelete === true, "staff with the tick are told they can delete");
    r = await M2(`/api/storage/items/${stairs.id}`, { method: "DELETE" });
    ok(r.status === 200, "…and can delete an item");
    await db.user.update({ where: { id: member.id }, data: { permissions: was } });

    r = await post(C, `/api/my-storage/${b.id}/items`, { itemIds: [truck.id], wantedOn: "2099-07-01" });
    const req2 = (await json(await M("/api/storage/requests"))).open.find(x => x.bookingId === b.id);
    r = await post(M, `/api/storage/requests/${req2.id}`, { action: "decline" });
    ok(r.status === 400, "declining needs a reason");
    r = await post(M, `/api/storage/requests/${req2.id}`, { action: "decline", reason: "That truck is under the 40ft load: next week" });
    ok(r.status === 200 && (await json(r)).request.status === "declined", "a request can be declined, with the reason");
    ok((await db.notification.count({ where: { userId: client.id, title: `Item request on ${b.number} can't be done` } })) > 0, "the client hears why");

    // All items, and searching
    j = await json(await M(`/api/storage/items?q=${encodeURIComponent("ZI Items")}`));
    ok(j.items?.length >= 8 && j.items.every(i => i.booking.id === b.id), "every item can be searched by client");
    j = await json(await M(`/api/storage/items?q=${wall.code}`));
    ok(j.items?.length === 1, "or by its code");
    ok((await C("/api/storage/items")).status === 403 || (await C("/api/storage/items")).status === 401, "clients can't see the storage team's item list");

    // Deleting ticked items (15 Dec): admins only, any item (out and back too), only this booking's
    const before = await db.storageItem.count({ where: { bookingId: b.id } });
    r = await A(`/api/storage/bookings/${b.id}/items`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemIds: [wall.id] }) });
    j = await json(r);
    ok(r.status === 200 && j.deleted === 1 && !j.items.some(i => i.id === wall.id), "an admin deletes a ticked item, even one that has been out and back");
    ok((await db.storageItem.count({ where: { bookingId: b.id } })) === before - 1, "only the ticked item goes");
    ok((await A(`/api/storage/bookings/${b.id}/items`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemIds: [] }) })).status === 400, "nothing ticked, nothing deleted");
    ok((await A(`/api/storage/items/${stairs.id}`, { method: "DELETE" })).status === 404, "a deleted item is gone");
  } finally {
    await db.storageItem.deleteMany({ where: { bookingId: { in: made.bookings } } });
    await db.storageBooking.deleteMany({ where: { id: { in: made.bookings } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } });
    await db.storageSpace.updateMany({ where: { id: { in: made.spaces } }, data: { stackedOnId: null } });
    await db.storageSpace.deleteMany({ where: { id: { in: made.spaces } } });
    if (made.job) { await db.storedPiece.deleteMany({ where: { jobId: made.job.id } }); await db.job.delete({ where: { id: made.job.id } }).catch(() => {}); }
    if (made.product) await db.rentalProduct.delete({ where: { id: made.product.id } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { startsWith: "Storage deposit to invoice: ST-" }, body: { startsWith: "ZI Items Client" } }, { title: { startsWith: "Items wanted out: ST-" }, body: { startsWith: "ZI Items Client" } }, { userId: client.id, title: { contains: ": ST-" } }, { userId: client.id, title: { startsWith: "Item request on ST-" } }] } }).catch(() => {});
    await db.user.update({ where: { id: client.id }, data: { clientId: clientWas } });
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
  }
});
