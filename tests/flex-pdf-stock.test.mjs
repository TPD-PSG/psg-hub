import { run, BASE } from "./lib.mjs";
import { jsPDF } from "jspdf";

// Rental kit from Flex's Inventory Count PDF (11 Dec 2026): the reader, the plan, and the upload
// (preview, pick, import, import again), on a small PDF laid out like Flex's.
export default () => run("flex-pdf-stock", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  let space = null, other = null;
  try {
    const C = await import("../lib/flexPdfStockCore.ts");
    ok(C.tidyFolderName("POWER CABLE") === "Power Cable" && C.tidyFolderName("BOLTS & WASHERS 2") === "Bolts & Washers", "Flex folder names come back to normal case, copy numbers dropped");
    ok(C.tidyFolderName("13A") === "13A" && C.tidyFolderName("IT") === "IT" && C.tidyFolderName("19MM WIDE") === "19mm Wide" && C.tidyFolderName("PVC TAPE") === "PVC Tape", "sizes and short names keep their capitals");
    ok(C.flexNum("1,100") === 1100 && C.flexNum("-1") === -1 && C.flexNum("") === null, "Flex's numbers are read");
    ok(C.flexDate("08/07/2025") === "2025-07-08" && C.flexDate("13/13/2025") === null, "Flex's dates are UK dates");
    ok(C.leftOutByDefault("Scenic Workshop") && !C.leftOutByDefault("Rigging"), "workshop materials start unticked, hire kit ticked");

    const P = (x, str, bold = false, w = str.length * 4) => ({ x, w, str, bold });
    const head = [P(22, "ITEM", true, 18), P(449, "Rental", true, 25), P(516, "All Locations", true, 50), P(594, "Purchase Date", true, 55), P(674, "Purchase Cost", true, 55), P(747, "Replacement Cost", true, 70)];
    const lines = [
      [P(113, "Production Solutions Group Limited", true)], [P(130, "Total Count", true)], [P(144, "1,656")],
      head,
      [P(22, "RIGGING > SHACKLES", true)],
      [P(22, "Bow Shackle"), P(457, "3", false, 5), P(537, "3", false, 5), P(693, "9.50", false, 15), P(773, "12.00", false, 18)],
      [P(30, "Barcode: 00867"), P(459, "1"), P(539, "1"), P(600, "08/07/2025", false, 40), P(693, "9.50"), P(773, "12.00")],
      [P(22, "LIGHTING > CONTROL > DESKS > MA", true)],
      [P(22, "grandMA3 Wing"), P(459, "1"), P(539, "1"), P(693, "4,800.00"), P(773, "5,590.00")],
      [P(30, "Barcode: PSG-82784 SN: 1551000000-104645"), P(459, "1"), P(539, "1"), P(693, "4,800.00"), P(773, "5,590.00")],
      [P(22, "Gaffer"), P(459, "0"), P(539, "0")],
      [P(22, "Remote"), P(459, "-1"), P(539, "-1")],
      [P(300, "Page 1 of 1")],
    ];
    const read = C.readFlexPdf(lines);
    const [shackle, wing, gaffer, remote] = read.products;
    ok(read.products.length === 4, "products are read, the header and totals left out");
    ok(shackle.category === "Rigging" && shackle.folder === "Shackles" && shackle.count === 3 && shackle.units[0].barcode === "00867" && shackle.units[0].purchasedAt === "2025-07-08", "category, folder, count, barcode and purchase date");
    ok(wing.folder === "Control / Desks / MA" && wing.units[0].serial === "1551000000-104645" && wing.replacementCost === 5590, "deep folders, serial numbers and costs");
    ok(gaffer.count === 0 && remote.problems.length === 1, "count 0 is fine; a negative count is a problem");
    ok("error" in C.readFlexPdf([[P(22, "Hello")]]), "a PDF without Flex's columns is turned away");
    const plan = C.planFlexImport(read.products, [{ id: 7, name: "bow shackle", category: "Rigging", folder: null, barcodes: [] }], new Map([["PSG-82784", "Desk (Other co)"]]));
    ok(plan[0].action === "update" && plan[0].productId === 7 && plan[0].addUnits.length === 1 && plan[0].makeUnits === 2, "matched by name: gets the folder, its Flex barcode and new barcodes for the rest");
    ok(plan[1].action === "new" && plan[1].addUnits.length === 0 && plan[1].problems[0].includes("already used"), "a barcode already on other kit isn't taken");
    ok(plan[2].action === "new" && plan[2].makeUnits === 0 && plan[3].action === "skip", "count 0 adds the product with no units; a negative count is skipped");

    // ── The upload ───────────────────────────────────────────────────────────
    space = await db.entity.create({ data: { name: "Flex PDF test co", shortName: "FX", slug: "flex-pdf-test", hasSpace: true, spaceKind: "rentals" } });
    other = await db.entity.create({ data: { name: "Flex PDF other co", slug: "flex-pdf-other", hasSpace: true, spaceKind: "rentals" } });
    await db.rentalProduct.create({ data: { entityId: other.id, name: "Their desk", units: { create: [{ barcode: "ZZFX-TAKEN" }] } } });

    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFontSize(8); // about the size Flex prints at
    const row = (y, cells, bold = false) => { doc.setFont("helvetica", bold ? "bold" : "normal"); for (const [x, t] of cells) doc.text(t, x, y); };
    row(40, [[22, "ITEM"], [449, "Rental"], [516, "All Locations"], [594, "Purchase Date"], [674, "Purchase Cost"], [747, "Replacement Cost"]], true);
    row(60, [[22, "RIGGING > SHACKLES"]], true);
    row(75, [[22, "ZZ Bow Shackle"], [459, "3"], [539, "3"], [693, "9.50"], [773, "12.00"]]);
    row(90, [[30, "Barcode: ZZFX-0001"], [459, "1"], [539, "1"], [600, "08/07/2025"], [693, "9.50"], [773, "12.00"]]);
    row(105, [[30, "Barcode: ZZFX-TAKEN"], [459, "1"], [539, "1"], [693, "9.50"], [773, "12.00"]]);
    row(125, [[22, "SCENIC WORKSHOP > BOLTS 2"]], true);
    row(140, [[22, "ZZ M10 Bolt"], [459, "0"], [539, "0"]]);
    row(160, [[22, "CONSUMABLES > GAFFER TAPE"]], true);
    row(175, [[22, "ZZ Gaffer"], [459, "0"], [539, "0"]]);
    const pdf = new Uint8Array(doc.output("arraybuffer"));
    const up = (who, bytes, keys, name = "inventory-count.pdf") => {
      const fd = new FormData();
      fd.append("file", new Blob([bytes], { type: "application/pdf" }), name);
      if (keys) fd.append("keys", JSON.stringify(keys));
      return fetch(`${BASE}/api/spaces/flex-pdf-test/rentals/flex-pdf`, { method: "POST", body: fd, headers: { cookie: who.cookie } });
    };
    ok((await up(f, pdf)).status === 403, "a freelancer can't import kit");
    ok((await up(m, new TextEncoder().encode("hello"))).status === 400, "only PDFs are read");
    const pre = await up(m, pdf);
    const { rows } = await pre.json();
    const byName = n => rows.find(r => r.name === n);
    ok(pre.status === 200 && rows.length === 3, `the preview lists the PDF's products (${rows.length})`);
    const sh = byName("ZZ Bow Shackle");
    ok(sh?.category === "Rigging" && sh.folder === "Shackles" && sh.addUnits.length === 1 && sh.makeUnits === 2 && sh.problems.some(p => p.includes("Their desk")), "the preview shows Flex's barcode, the barcode used elsewhere, and new barcodes for the rest");
    ok(byName("ZZ M10 Bolt")?.category === "Scenic Workshop" && byName("ZZ M10 Bolt")?.folder === "Bolts", "a real PDF's headings become the category and folder");
    ok(await db.rentalProduct.count({ where: { entityId: space.id } }) === 0, "the preview adds nothing");

    const imp = await up(m, pdf, [sh.key, byName("ZZ Gaffer").key]);
    const done = await imp.json();
    ok(imp.status === 200 && done.added === 2 && done.units === 3 && done.newBarcodes === 2, `only the ticked products come in (${JSON.stringify(done)})`);
    const kit = await db.rentalProduct.findMany({ where: { entityId: space.id }, include: { units: { orderBy: { barcode: "asc" } } } });
    const s1 = kit.find(k => k.name === "ZZ Bow Shackle");
    ok(kit.length === 2 && !kit.some(k => k.name === "ZZ M10 Bolt"), "the unticked bolt was left out");
    ok(s1?.category === "Rigging" && s1.folder === "Shackles" && s1.replacementCost === 12 && s1.units.length === 3, "the product has its category, folder, replacement cost and 3 units");
    const flexUnit = s1?.units.find(u => u.barcode === "ZZFX-0001");
    ok(flexUnit && flexUnit.purchaseCost === 9.5 && flexUnit.purchasedAt?.toISOString().startsWith("2025-07-08"), "Flex's unit keeps its barcode, cost and purchase date");
    ok(s1?.units.filter(u => u.barcode.startsWith("FX")).length === 2, "the rest of Flex's count get new Hub barcodes");
    ok(kit.find(k => k.name === "ZZ Gaffer")?.units.length === 0, "a count-0 product comes in with no units");

    const again = await (await up(m, pdf)).json();
    ok(again.rows.find(r => r.name === "ZZ Bow Shackle")?.action === "same" && again.rows.find(r => r.name === "ZZ Gaffer")?.action === "same", "reading the PDF again finds what's already in: nothing doubled");
    ok((await up(m, pdf, [])).status === 400, "importing with nothing ticked is turned away");
  } finally {
    for (const e of [space, other]) if (e) {
      await db.rentalProduct.deleteMany({ where: { entityId: e.id } });
      await db.entity.delete({ where: { id: e.id } }).catch(() => {});
    }
  }
});
