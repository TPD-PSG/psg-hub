import { run, BASE } from "./lib.mjs";

// Assets, stage 1 (15 Dec 2026): the register. Any staff login adds and edits; numbers A-1628 on (16 Dec 2026; A-0001 on before),
// never the same as a kit barcode; the QR label (/k/<number>) opens the asset; search finds it from a
// scanned label; photos and receipts; history; book value for Finance and directors only; bulk import.
// Done when: every PSG and TWS asset is in, labelled and findable by scanning.
export default () => run("assets-register", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { psg: null, tws: null, other: null, settings: null };
  try {
    const core = await import("../lib/assetsCore.ts");
    ok(core.nextAssetNumbers(["A-0001", "A-0003", "RC000437"])[0] === "A-1628" && core.nextAssetNumbers([], 2).join() === "A-1628,A-1629" && core.nextAssetNumbers(["A-1700"])[0] === "A-1701", "numbers start at A-1628, then run on after the highest used");
    ok(core.typeFrom("Laptops") === "it" && core.typeFrom("", "Makita drill") === "power_tool" && core.typeFrom("Van") === "vehicle" && core.typeFrom("Workshop machine") === "machine" && core.typeFrom("") === "other", "a type from what a sheet says, or a guess from the name");
    ok(core.statusFrom("Broken") === "repair" && core.statusFrom("") === "in_use" && core.statusFrom("Sold") === "disposed", "a status from what a sheet says");
    const cos = [{ id: 1, name: "Production Solutions Group Ltd", shortName: "PSG" }, { id: 2, name: "The Workshop Stoke", shortName: "TWS" }];
    const sheet = [["Asset tag", "Item", "Company", "Category", "Purchase date", "Cost", "Serial no"], ["", "Dell laptop", "PSG", "Laptop", "14/03/2025", "£1,049.00", "ABC1"], ["OLD-77", "Bandsaw", "Workshop", "", new Date("2024-01-02T00:00:00Z"), 2400, ""], ["", "", "", "", "", "", ""], ["", "Kettle", "Acme", "", "", "", ""], ["", "Chair", "PSG", "", "31/02/2025", "", ""], ["OLD-77", "Second bandsaw", "TWS", "", "", "", ""]];
    const r = core.readImport(sheet, cos, null);
    ok(r.rows.length === 5 && r.rows[0].asset.entityId === 1 && r.rows[0].asset.type === "it" && r.rows[0].asset.cost === 1049 && r.rows[0].asset.boughtAt.toISOString().startsWith("2025-03-14") && r.rows[0].asset.serial === "ABC1", "an import row: company by short name, type, £ amount, UK date, serial");
    ok(r.rows[1].number === "OLD-77" && r.rows[1].asset.entityId === 2 && r.rows[1].asset.type === "machine", "an old tag is kept; 'Workshop' means TWS; a bandsaw is a workshop machine");
    ok(/No company "Acme"/.test(r.rows[2].error) && /isn't a date/.test(r.rows[3].error) && /also on row/.test(r.rows[4].error), "bad rows say why: unknown company, impossible date, a number used twice");
    ok(core.readImport([["Foo", "Bar"]], cos, 1).error?.includes("Name"), "a sheet with no Name column is refused");

    // Two test companies as PSG and TWS (the Inter-company settings say which they are)
    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.psg = await db.entity.create({ data: { name: "ZZ Assets PSG", shortName: "ZZP" } });
    made.tws = await db.entity.create({ data: { name: "ZZ Assets TWS", shortName: "ZZT", slug: "zz-assets-tws", hasSpace: true } });
    made.other = await db.entity.create({ data: { name: "ZZ Assets Other" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id, twsEntityId: made.tws.id }, create: { id: 1, psgEntityId: made.psg.id, twsEntityId: made.tws.id } });

    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    ok((await c("/api/assets")).status === 403 && (await f("/api/assets")).status === 403, "clients and freelancers can't see the register");
    ok((await f("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.psg.id, type: "it", name: "ZZ laptop" }) })).status === 403, "a freelancer can't add one");
    ok((await m("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.other.id, type: "it", name: "ZZ laptop" }) })).status === 400, "only PSG or TWS can own an asset");
    ok((await m("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.psg.id, type: "it", name: "" }) })).status === 400, "an asset needs a name");

    // A staff member (no special ticks) adds a laptop
    let res = await m("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.psg.id, type: "it", name: "ZZ Dell laptop", make: "Dell", model: "Latitude 5440", serial: "ZZSN1", boughtAt: "2026-03-14", cost: "1049", warrantyEnd: "2029-03-14", location: "ZZ Office", supplierName: "ZZ Dell UK" }) });
    const laptop = (await res.json()).asset;
    ok(res.status === 201 && /^A-\d{4,}$/.test(laptop.number) && laptop.cost === 1049 && laptop.entity.id === made.psg.id, "any staff login adds an asset; it gets an A- number");
    res = await a("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.tws.id, type: "machine", name: "ZZ Panel saw", location: "ZZ Workshop" }) });
    const saw = (await res.json()).asset;
    ok(res.status === 201 && saw.number !== laptop.number, "the next one gets the next number");

    // A kit barcode is never reused as an asset number
    const kitProduct = await db.rentalProduct.create({ data: { entityId: made.tws.id, name: "ZZ kit for assets test" } });
    const next = (await db.asset.findMany({ select: { number: true } })).map(x => x.number);
    const clash = core.nextAssetNumbers(next)[0];
    await db.rentalUnit.create({ data: { productId: kitProduct.id, barcode: clash } });
    const ppe = (await (await m("/api/assets", { method: "POST", body: JSON.stringify({ entityId: made.tws.id, type: "ppe", name: "ZZ Harness" }) })).json()).asset;
    ok(ppe.number !== clash, "a number already on a kit label is skipped");

    // Findable: the list, filters, and a scanned label
    let list = await (await m(`/api/assets?company=${made.psg.id}`)).json();
    ok(list.assets.some(x => x.id === laptop.id) && !list.assets.some(x => x.id === saw.id), "the company filter shows only that company's assets");
    list = await (await m(`/api/assets?type=machine&q=ZZ`)).json();
    ok(list.assets.length >= 1 && list.assets.every(x => x.type === "machine"), "the type filter");
    list = await (await m(`/api/assets?q=${encodeURIComponent(`${BASE}/k/${laptop.number}`)}`)).json();
    ok(list.assets.length === 1 && list.assets[0].id === laptop.id, "a scanned label (its web address) finds the asset");
    list = await (await m(`/api/assets?q=zzsn1`)).json();
    ok(list.assets.some(x => x.id === laptop.id), "search by serial number");
    const scan = await m(`/k/${laptop.number}`);
    ok([307, 308].includes(scan.status) && (scan.headers.get("location") ?? "").endsWith(`/assets/${laptop.number}`), "the QR label's link opens the asset");
    const one = await (await m(`/api/assets/${laptop.number}`)).json();
    ok(one.asset?.id === laptop.id && one.events.some(e => e.kind === "added"), "the asset by its number, with its history");

    // Labels: the kit tag, with the number in the QR
    const lbl = await m(`/assets/labels?ids=${laptop.id},${saw.id}`);
    const html = await lbl.text();
    ok(lbl.status === 200 && html.includes(laptop.number) && html.includes(saw.number) && html.includes("50 × 25 mm"), "labels print on the kit tag size");

    // Book value is for Finance and directors
    await db.asset.update({ where: { id: laptop.id }, data: { bookValue: 700, bookValueAt: new Date() } });
    ok((await (await m(`/api/assets/${laptop.id}`)).json()).asset.bookValue === null, "a staff member without Finance doesn't see book value");
    ok((await (await a(`/api/assets/${laptop.id}`)).json()).asset.bookValue === 700, "an admin (director) does");
    await m(`/api/assets/${laptop.id}`, { method: "PATCH", body: JSON.stringify({ bookValue: 1 }) });
    ok((await db.asset.findUnique({ where: { id: laptop.id } })).bookValue === 700, "book value can't be typed in: it comes from Sage");

    // Changes and moves are in the history
    res = await m(`/api/assets/${laptop.id}`, { method: "PATCH", body: JSON.stringify({ location: "ZZ Meeting room" }) });
    ok(res.status === 200 && (await res.json()).asset.location === "ZZ Meeting room", "staff can change an asset");
    await m(`/api/assets/${laptop.id}`, { method: "PATCH", body: JSON.stringify({ status: "spare" }) });
    const ev = (await (await m(`/api/assets/${laptop.id}`)).json()).events;
    ok(ev.some(e => e.kind === "moved" && e.text === "Moved to ZZ Meeting room") && ev.some(e => e.kind === "status" && /In use → Spare/.test(e.text)), "a move and a status change go in the history");
    ok((await m(`/api/assets/${laptop.id}`, { method: "PATCH", body: JSON.stringify({ number: saw.number }) })).status === 400, "can't take another asset's number");

    // Photos and receipts
    const PDF = "data:application/pdf;base64,JVBERi0xLjQKJcTl8uXrCg==";
    res = await m(`/api/assets/${laptop.id}/files`, { method: "POST", body: JSON.stringify({ files: [{ name: "receipt.pdf", dataUrl: PDF }] }) });
    const withFile = (await res.json()).asset;
    ok(res.status === 201 && withFile.files.length === 1 && withFile.files[0].kind === "receipt", "a PDF goes on as the receipt");
    ok((await m(`/api/assets/${laptop.id}/files`, { method: "POST", body: JSON.stringify({ files: [{ name: "x.exe", dataUrl: "data:application/x-msdownload;base64,AAAA" }] }) })).status === 400, "only photos and PDFs");
    const fileRes = await m(`/api/asset-files/${withFile.files[0].id}`);
    ok(fileRes.status === 200 && fileRes.headers.get("content-type") === "application/pdf", "staff can open the receipt");
    ok((await c(`/api/asset-files/${withFile.files[0].id}`)).status === 403, "a client can't");

    // Bulk import: read first, then add
    const csv = `Asset number,Name,Company,Type,Date bought,Cost,Location\n,ZZ Import iPhone,ZZP,Phone,01/06/2026,899,ZZ Office\nZZ-OLD-9,ZZ Import drill,ZZT,Power tool,,120,ZZ Cage\n${laptop.number},ZZ Import clash,ZZP,,,,\n,ZZ Import nowhere,Nobody,,,,\n`;
    const dataUrl = `data:text/csv;base64,${Buffer.from(csv).toString("base64")}`;
    res = await m("/api/assets/import", { method: "POST", body: JSON.stringify({ name: "assets.csv", dataUrl }) });
    const pre = await res.json();
    ok(res.status === 200 && pre.rows.length === 4 && pre.rows.filter(r => !r.error).length === 2 && /already on an asset/.test(pre.rows[2].error), "the import shows each row first, and which can't come in");
    ok((await db.asset.count({ where: { name: { startsWith: "ZZ Import" } } })) === 0, "nothing is added until it's confirmed");
    res = await m("/api/assets/import", { method: "POST", body: JSON.stringify({ name: "assets.csv", dataUrl, save: true }) });
    const done = await res.json();
    ok(res.status === 201 && done.made.length === 2 && done.made.includes("ZZ-OLD-9") && done.skipped.length === 2, "confirmed: good rows added, old tags kept, bad rows left out");
    const drill = await db.asset.findUnique({ where: { number: "ZZ-OLD-9" }, include: { events: true } });
    ok(drill?.entityId === made.tws.id && drill.type === "power_tool" && drill.events.some(e => e.kind === "imported"), "an imported asset has its company, type and an 'imported' history line");
    ok((await (await m(`/api/assets?q=${encodeURIComponent(`${BASE}/k/ZZ-OLD-9`)}`)).json()).assets.length === 1, "an imported old tag is findable by scanning too");

    // Deleting an asset added by mistake: directors only, with its history (16 Dec 2026)
    ok((await (await m(`/api/assets/${drill.id}`)).json()).canDelete === false && (await (await a(`/api/assets/${drill.id}`)).json()).canDelete === true, "only directors are offered Delete");
    ok((await m(`/api/assets/${drill.id}`, { method: "DELETE" })).status === 403, "a staff member can't delete an asset");
    ok((await a(`/api/assets/${drill.id}`, { method: "DELETE" })).status === 200 && !(await db.asset.findUnique({ where: { id: drill.id } })) && (await db.assetEvent.count({ where: { assetId: drill.id } })) === 0, "a director deletes it, and its history goes with it");
    ok((await db.auditEntry.count({ where: { area: "assets", targetId: drill.id } })) === 1, "the deletion is in the audit log");
    await db.auditEntry.deleteMany({ where: { area: "assets", targetId: drill.id } });
  } finally {
    const ids = [made.psg?.id, made.tws?.id, made.other?.id].filter(Boolean);
    if (ids.length) {
      await db.asset.deleteMany({ where: { entityId: { in: ids } } });
      await db.rentalProduct.deleteMany({ where: { entityId: { in: ids } } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null, twsEntityId: made.settings?.twsEntityId ?? null } }).catch(() => {});
      await db.entity.deleteMany({ where: { id: { in: ids } } });
    }
  }
});
