import crypto from "node:crypto";
import { run } from "./lib.mjs";
import { guessType, isAssetNominal, parseBookValues } from "../lib/assetSageCore.ts";

// Assets, stage 10 (15 Dec 2026): the Sage link through the Hub's Sage 50 files. A supplier bill line coded
// to a fixed-asset nominal makes a draft asset; the keepers add it to the register; Finance puts the asset
// number on the Sage fixed asset; book values are read back from Sage's Fixed Asset Register; subscription
// costs come from the tool's Sage supplier's bills. Done when: a new laptop bought through Sage appears as a draft asset.
export default () => run("assets-sage", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { psg: null, settings: null, keepers: undefined, supplier: null, invoices: [], software: null };
  try {
    // The rules
    ok(isAssetNominal("0030") && isAssetNominal("0050") && !isAssetNominal("0031") && !isAssetNominal("0010") && !isAssetNominal("5000"), "fixed-asset codes count; depreciation, property and costs don't");
    ok(guessType("0030", "Dell Latitude 5440 laptop") === "it" && guessType("0020", "Makita DHP486 drill") === "power_tool" && guessType("0050", "Ford Transit") === "vehicle" && guessType("0040", "Desk") === "office", "the type is guessed from the code and the words");
    const bv = parseBookValues([["Fixed Asset Register"], ["Reference", "Description", "Cost", "Depreciation", "Net Book Value"], ["A-0001", "Laptop", "1,000.00", "300.00", "700.00"], ["Totals", "", "", "", "700.00"]]);
    ok(bv.length === 1 && bv[0].ref === "A-0001" && bv[0].bookValue === 700, "Sage's Fixed Asset Register is read: reference and net book value");

    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.keepers = await db.setting.findUnique({ where: { key: "assets.keepers" } });
    if (made.keepers) await db.setting.update({ where: { key: "assets.keepers" }, data: { value: "{}" } });
    made.psg = await db.entity.create({ data: { name: "ZZ Sage PSG", shortName: "ZZSG" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id }, create: { id: 1, psgEntityId: made.psg.id } });
    made.supplier = await db.supplier.create({ data: { name: `ZZ Sage Supplier ${tag}`, defaultNominal: "0030" } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    const wait = async who => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === "assetSage")?.items ?? [];

    // A bill typed in by Finance: two laptops on 0030, and delivery on 5000
    const inv = await db.companyInvoice.create({ data: { type: "purchase", description: `ZZ laptops ${tag}`, party: made.supplier.name, supplierId: made.supplier.id, entityId: made.psg.id, reference: `ZZ-INV-${tag}`, netAmount: 1815, vatAmount: 363, status: "received", issueDate: new Date(),
      lines: { create: [{ description: `ZZ Dell Latitude 5440 laptop ${tag}`, quantity: 2, unitPrice: 900, nominalCode: "0030" }, { description: "ZZ Delivery", quantity: 1, unitPrice: 15, nominalCode: "5000" }] } } });
    made.invoices.push(inv.id);

    ok((await f("/api/assets/sage")).status === 403 && (await c("/api/assets/sage")).status === 403, "freelancers and clients don't see it");
    let d = await (await m("/api/assets/sage")).json();
    const draft = d.drafts.find(x => x.invoiceId === inv.id);
    ok(!!draft && draft.description.includes("Dell Latitude") && draft.quantity === 2 && draft.cost === 900 && draft.typeGuess === "it", "DONE WHEN: the new laptops bought on a supplier bill appear as a draft asset");
    ok(!d.drafts.some(x => x.invoiceId === inv.id && /Delivery/.test(x.description)), "the delivery line (a cost, not an asset) doesn't");
    await m("/api/assets/sage");
    ok((await db.assetDraft.count({ where: { invoiceId: inv.id } })) === 1, "looking again doesn't make it twice");
    ok((await wait(a)).some(i => i.text === `New asset bought: 2 × ZZ Dell Latitude 5440 laptop ${tag}`), "the keepers (admins when none) see it in Waiting on you");
    ok(!(await wait(m)).some(i => i.text.includes(tag)), "not other staff");

    // Added to the register
    ok((await post(m, "/api/assets/sage", { make: { id: draft.id, type: "it" } })).status === 400, "a member who isn't a keeper can't add it");
    let r = await post(a, "/api/assets/sage", { make: { id: draft.id, type: "it", name: "ZZ Dell Latitude 5440", serials: ["ZZSN1", "ZZSN2"], location: "ZZ Office" } });
    d = await r.json();
    const assets = await db.asset.findMany({ where: { id: { in: d.made } }, orderBy: { id: "asc" } });
    ok(r.status === 201 && assets.length === 2 && assets.every(x => x.cost === 900 && x.supplierId === made.supplier.id && x.entityId === made.psg.id && x.type === "it" && x.boughtAt) && assets[1].serial === "ZZSN2", "an admin adds them: two assets with the bill's cost, supplier and date");
    ok(!d.drafts.some(x => x.id === draft.id), "and the draft's done");
    let items = await wait(a);
    ok(assets.every(x => items.some(i => i.text === `Put ${x.number} on its Sage fixed asset`)), "Finance is asked to put the asset numbers on the Sage fixed assets");
    await post(a, `/api/assets/${assets[0].id}`, { sageRef: `ZZFA${tag}` }, "PATCH");
    items = await wait(a);
    ok(!items.some(i => i.text.includes(assets[0].number)) && items.some(i => i.text.includes(assets[1].number)), "once its Sage ref is typed in, it's off the list");

    // A bill with no lines, coded by the supplier's default: a draft that's dismissed
    const inv2 = await db.companyInvoice.create({ data: { type: "purchase", description: `ZZ office chair ${tag}`, party: made.supplier.name, supplierId: made.supplier.id, entityId: made.psg.id, netAmount: 120, vatAmount: 24, status: "received", issueDate: new Date() } });
    made.invoices.push(inv2.id);
    d = await (await a("/api/assets/sage")).json();
    const d2 = d.drafts.find(x => x.invoiceId === inv2.id);
    ok(!!d2 && d2.quantity === 1 && d2.cost === 120, "a bill with no lines on the supplier's fixed-asset code makes a draft too");
    ok((await post(a, "/api/assets/sage", { dismiss: { id: d2.id } })).status === 400, "dismissing needs a reason");
    d = await (await post(a, "/api/assets/sage", { dismiss: { id: d2.id, note: "ZZ a repair, not new" } })).json();
    ok(!d.drafts.some(x => x.id === d2.id) && d.recent.some(x => x.id === d2.id && x.status === "dismissed"), "dismissed with a reason");

    // Book values read back from Sage
    const csv = `Fixed Asset Register\r\nReference,Description,Cost,Depreciation,Net Book Value\r\nZZFA${tag},Laptop,900.00,200.00,700.00\r\n${assets[1].number},Laptop,900.00,250.00,650.00\r\nZZNOPE${tag},Old van,5000,5000,0\r\n`;
    const file = { name: "far.csv", dataUrl: "data:text/csv;base64," + Buffer.from(csv).toString("base64") };
    ok((await post(m, "/api/assets/sage", { bookValues: file })).status === 400, "only Finance reads in book values");
    d = await (await post(a, "/api/assets/sage", { bookValues: file })).json();
    const after = await db.asset.findMany({ where: { id: { in: assets.map(x => x.id) } }, orderBy: { id: "asc" } });
    ok(d.read.matched === 2 && d.read.unmatched.length === 1 && after[0].bookValue === 700 && after[1].bookValue === 650, "matched by Sage ref or asset number; the unknown one is listed");
    ok((await (await m(`/api/assets/${assets[0].id}`)).json()).asset.bookValue == null && (await (await a(`/api/assets/${assets[0].id}`)).json()).asset.bookValue === 700, "the book value shows to Finance and directors only");

    // Subscription costs from the Sage supplier's bills
    await post(a, "/api/assets/software", { name: `ZZ Sage Tool ${tag}`, supplierId: made.supplier.id });
    made.software = await db.software.findFirst({ where: { name: `ZZ Sage Tool ${tag}` } });
    const sw = await (await a("/api/assets/software")).json();
    ok(sw.list.find(t => t.id === made.software.id)?.billed?.year === 1935, "a tool's Sage supplier's bills in the last 12 months show on Software");
    ok((await (await m("/api/assets/software")).json()).list.find(t => t.id === made.software.id)?.billed == null, "only to Finance and directors");
  } finally {
    if (made.software) await db.software.delete({ where: { id: made.software.id } }).catch(() => {});
    if (made.invoices.length) { await db.assetDraft.deleteMany({ where: { invoiceId: { in: made.invoices } } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } }); }
    if (made.keepers) await db.setting.update({ where: { key: "assets.keepers" }, data: { value: made.keepers.value } });
    if (made.psg) {
      await db.asset.deleteMany({ where: { entityId: made.psg.id } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null } }).catch(() => {});
      await db.entity.delete({ where: { id: made.psg.id } }).catch(() => {});
    }
    if (made.supplier) await db.supplier.delete({ where: { id: made.supplier.id } }).catch(() => {});
  }
});
