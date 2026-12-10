import { run } from "./lib.mjs";
import { readSupplierCsv, planImport, nameKey } from "../lib/supplierImportCore.ts";
import { lookAlikes } from "../lib/supplierName.ts";
import { supplierSpend } from "../lib/supplierSpendCore.ts";

// Supplier import from a Sage 50 supplier list (10 Dec 2026). Reads the CSV by its headings, shows what it
// would add, then adds only new suppliers. Its own ZZ suppliers are removed at the end. Emails are example.test.
export default () => run("supplier-import", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const tag = Date.now().toString(36).toUpperCase().slice(-5);

  // ── Reading the file ────────────────────────────────────────────────────
  const sage = [
    `"Account Reference","Account Name","Street1","Street2","Town","County","Post Code","Contact Name","Telephone","E-mail","Payment Due Days","Default Nominal Code","VAT Number","Balance"`,
    `"ZZA${tag}","ZZ Import Timber ${tag} Ltd","Unit 4","Mill Lane","Stoke-on-Trent","Staffordshire","ST1 1AA","Sam Jones","01782 000000","sales@zz-timber.example.test","30","5000","GB123456789","120.50"`,
    `"ZZB${tag}","ZZ Import Lighting ${tag}","","","","","","","","not-an-email","45 days","99999999","",""`,
    `"","","","","","","","","","","","","",""`,
    `"ZZC${tag}","  ","","","","","","","","","","","",""`,
    `"ZZD${tag}","ZZ Import Timber ${tag} Limited","","","","","","","","","","","",""`,
  ].join("\r\n");
  const r = readSupplierCsv(sage);
  ok(!("error" in r) && r.rows.length === 3, "reads a Sage supplier list by its headings, skipping blank lines");
  const t = r.rows[0];
  ok(t.name === `ZZ Import Timber ${tag} Ltd` && t.accountRef === `ZZA${tag}` && t.contactName === "Sam Jones" && t.phone === "01782 000000", "name, Sage code, contact and phone come across");
  ok(t.address === "Unit 4\nMill Lane\nStoke-on-Trent\nStaffordshire\nST1 1AA", "the address lines are joined in order");
  ok(t.email === "sales@zz-timber.example.test" && r.rows[1].email === null, "a good email is kept; a bad one is left off");
  ok(t.paymentTermsDays === 30 && r.rows[1].paymentTermsDays === 45, "payment terms read as days, even written '45 days'");
  ok(t.nominal === "5000" && t.notes === "VAT number: GB123456789", "default nominal kept; VAT number goes in the notes");
  ok(r.skipped.length === 1 && r.skipped[0].line === 4 && r.skipped[0].why === "No name", "a row with no name is skipped, with its row number (blank lines aren't counted)");
  ok(r.unused.includes("Balance"), "columns it doesn't use are listed");
  ok("error" in readSupplierCsv(`"Telephone","Email"\n"1","a@b.example.test"`), "a file with no name column is refused");
  ok("error" in readSupplierCsv(`"Account Name"`), "a file with only headings is refused");
  ok(readSupplierCsv(`Name,Phone\nZZ Plain,0123`).rows?.[0]?.name === "ZZ Plain", "a plain spreadsheet with a Name column works too");
  ok(readSupplierCsv(`"Account Reference","Account Name"\n"TOOLONGCODE1","ZZ X"`).rows[0].accountRef === null, "a code longer than Sage's 8 characters is left off");

  // ── Matching the register ───────────────────────────────────────────────
  ok(nameKey("Smith & Sons Ltd") === nameKey("smith and sons limited"), "names match ignoring Ltd/Limited, & and case");
  const reg = [{ id: 1, name: "Smith & Sons Ltd" }, { id: 2, name: "Other Co" }];
  const sp = supplierSpend(reg,
    [{ supplierId: 1, party: "x", netAmount: 100, kind: "invoice" }, { supplierId: null, party: "Smith and Sons Limited", netAmount: 50, kind: "invoice" }, { supplierId: null, party: "Smith & Sons", netAmount: 20, kind: "credit" }, { supplierId: null, party: "Nobody", netAmount: 999, kind: "invoice" }],
    [{ supplierId: 2, supplierName: null, status: "approved", total: 40 }, { supplierId: 2, supplierName: null, status: "cancelled", total: 500 }, { supplierId: null, supplierName: "other co.", status: "draft", total: 7 }]);
  ok(sp[1].invoices === 2 && sp[1].spent === 130 && sp[2].pos === 1 && sp[2].poValue === 40 && Object.keys(sp).length === 2, "spend counts linked and same-name invoices, takes off credit notes, skips cancelled and draft POs");
  ok(lookAlikes("smith and sons limited", reg).map(x => x.id).join() === "1" && lookAlikes("Smith & Sons", reg, 1).length === 0 && lookAlikes("Ltd", reg).length === 0, "adding by hand warns of a look-alike, but not about itself or a near-empty name");
  const plan = planImport(r.rows, [{ id: 1, name: "Somebody Else", accountRef: `ZZB${tag}` }]);
  ok(plan.add.length === 1 && plan.add[0].accountRef === `ZZA${tag}`, "new suppliers are kept to add");
  ok(plan.already.some(a => a.by === "code" && a.name.startsWith("ZZ Import Lighting")), "one with the same Sage code is already in the register");
  ok(plan.repeats.length === 1 && plan.repeats[0].line === 5, "the same supplier twice in the file is only added once");

  // ── The route ───────────────────────────────────────────────────────────
  const a = await login(admin.email), f = await login(freelancer.email);
  const post = (who, body) => who("/api/suppliers/import", { method: "POST", body: JSON.stringify(body) });
  const existing = await db.supplier.create({ data: { name: `ZZ Import Lighting ${tag}`, category: "other" } });
  try {
    ok((await post(f, { csv: sage })).status === 403, "freelancers can't import suppliers");
    ok((await post(a, { csv: "" })).status === 400, "no file, nothing done");
    const before = await db.supplier.count();
    const dry = await json(await post(a, { csv: sage }));
    ok(dry.add?.length === 1 && dry.already?.length === 1 && dry.repeats?.length === 1 && dry.skipped?.length === 1, "first it only shows what it would do");
    ok((await db.supplier.count()) === before, "...and changes nothing");
    ok(dry.already[0].by === "name", "a supplier already in the register by name is found");
    const done = await json(await post(a, { csv: sage, apply: true }));
    const made = await db.supplier.findFirst({ where: { accountRef: `ZZA${tag}` } });
    ok(done.added === 1 && made?.name === `ZZ Import Timber ${tag} Ltd` && made.paymentTermsDays === 30 && made.email === "sales@zz-timber.example.test", "adding creates the new supplier with its details");
    ok((await db.supplier.count()) === before + 1, "only the new one is added");
    ok((await db.supplier.findUnique({ where: { id: existing.id } })).accountRef === null, "the one already in the register is left as it was");
    const again = await json(await post(a, { csv: sage }));
    ok(again.add?.length === 0 && again.already?.length === 3 && again.repeats?.length === 0, "importing the same file again adds nothing");

    // A member with Suppliers but without Finance: account codes are left off
    const keep = (await db.user.findUnique({ where: { id: member.id } })).permissions;
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["suppliers"], allProductions: true }) } });
    try {
      const m2 = await login(member.email);
      const d2 = await json(await post(m2, { csv: `"Account Reference","Account Name"\n"ZZE${tag}","ZZ Import Paint ${tag}"` }));
      ok(d2.add?.length === 1 && d2.add[0].accountRef === null && d2.codesLeftOff === true, "without Finance, Sage codes are left off and it says so");

      // Adding and editing (10 Dec 2026): staff with the Suppliers tick, not just admins; deleting stays admin-only
      const put = (who, id, body) => who(`/api/suppliers/${id}`, { method: "PUT", body: JSON.stringify(body) });
      let res = await m2("/api/suppliers", { method: "POST", body: JSON.stringify({ name: `ZZ Import Staff Added ${tag}` }) });
      const made2 = await json(res);
      ok(res.status === 200 && made2.id, "staff with the Suppliers tick can add a supplier");
      ok((await put(m2, made2.id, { name: `ZZ Import Staff Edited ${tag}`, category: "other" })).status === 200 && (await db.supplier.findUnique({ where: { id: made2.id } })).name === `ZZ Import Staff Edited ${tag}`, "...and edit one");
      ok((await m2(`/api/suppliers/${made2.id}`, { method: "DELETE" })).status === 403 && !!(await db.supplier.findUnique({ where: { id: made2.id } })), "...but only admins can delete one");
      ok((await f("/api/suppliers", { method: "POST", body: JSON.stringify({ name: `ZZ Import Freelancer ${tag}` }) })).status === 403, "freelancers can see the register but can't add to it");
      ok((await put(f, made2.id, { name: "ZZ Import hacked", category: "other" })).status === 403 && (await f(`/api/suppliers/${made2.id}`, { method: "DELETE" })).status === 403, "...or change or delete a supplier");
      ok((await f("/api/suppliers")).status === 200, "freelancers can still read it");

      // Setting the category of several at once
      const cat = (who, body) => who("/api/suppliers/category", { method: "POST", body: JSON.stringify(body) });
      res = await cat(m2, { ids: [made2.id], category: "transport" });
      ok(res.status === 200 && (await json(res)).updated === 1 && (await db.supplier.findUnique({ where: { id: made2.id } })).category === "transport", "staff with Suppliers can set the category of ticked suppliers");
      ok((await cat(m2, { ids: [made2.id], category: "nonsense" })).status === 400 && (await cat(m2, { ids: [], category: "other" })).status === 400, "it needs a real category and at least one supplier");
      ok((await cat(f, { ids: [made2.id], category: "other" })).status === 403, "freelancers can't");
      ok((await f("/api/suppliers/spend")).status === 403 && (await m2("/api/suppliers/spend")).status === 403, "spend is only for people with Finance");
      const adm = await login(users[3].email);
      res = await adm("/api/suppliers/spend");
      ok(res.status === 200 && typeof (await json(res)).spend === "object", "admins see spend");
    } finally { await db.user.update({ where: { id: member.id }, data: { permissions: keep } }); }
  } finally {
    await db.supplier.deleteMany({ where: { AND: [{ name: { startsWith: "ZZ Import " } }, { name: { contains: tag } }] } });
  }
});
