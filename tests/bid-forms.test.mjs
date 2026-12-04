import { run, BASE } from "./lib.mjs";
import JSZip from "jszip";
import ExcelJS from "exceljs";

// Tenders and bids, stage 4 (4 Dec 2026): the buyer's forms. Fields fill from the company profile
// and the compliance register (Filled from Hub / Attached), expired certificates and gaps show
// Needs you, a person's answer is never overwritten, and Word and Excel forms download filled in.
// No test calls Claude: reading a form with AI is only checked where it refuses.
export default () => run("bid-forms", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const ids = [];
  let entityId = null;
  try {
    const core = await import("../lib/bidFormsCore.ts");
    const now = new Date("2026-12-04T12:00:00Z");
    const profile = { legalName: "Example Events Limited", companyNumber: "09876543", vatNumber: null, turnover: [{ year: 2025, amount: 1500000 }, { year: 2024, amount: 1300000 }] };
    const item = (id, o) => ({ id, entityId: null, category: "insurance", name: "Public liability", issuer: "Example Insurer", reference: null, cover: "£10m public liability", expiresAt: "2027-06-01T00:00:00Z", reviewAt: null, version: null, ...o });
    const ctx = { profile, items: [item(1, {}), item(2, { name: "Employer's liability", cover: "£10m employer's liability", expiresAt: "2026-11-01T00:00:00Z" })], entityId: 5 };
    let r = core.resolveSource("profile.legalName", ctx, now);
    ok(r.status === "hub" && r.value === "Example Events Limited" && r.from === "Company profile", "a profile fact fills from the Hub");
    ok(core.resolveSource("profile.vatNumber", ctx, now).status === "needs", "a gap in the profile needs a person");
    ok(core.resolveSource("profile.turnover", ctx, now).value === "£1,500,000 (2025) · £1,300,000 (2024)", "turnover gives the last two years");
    ok(core.resolveSource("profile.turnover", { ...ctx, profile: { ...profile, turnover: [{ year: 2025, amount: 1 }] } }, now).status === "needs", "one year's turnover isn't enough");
    r = core.resolveSource("insurance.public_liability", ctx, now);
    ok(r.status === "attached" && r.complianceItemId === 1 && r.value.includes("£10m public liability") && r.value.includes("expires 1 Jun 2027"), "an in-date insurance is attached from the register, with its cover and expiry");
    r = core.resolveSource("insurance.employers_liability", ctx, now);
    ok(r.status === "needs" && r.complianceItemId === 2 && r.from.startsWith("Expired"), "an expired one needs renewing");
    ok(core.resolveSource("insurance.professional_indemnity", ctx, now).from === "Not in the compliance register", "one that isn't in the register says so");
    const both = [item(1, { expiresAt: "2026-01-01T00:00:00Z" }), item(3, { expiresAt: "2027-01-01T00:00:00Z" }), item(4, { entityId: 9, expiresAt: "2028-01-01T00:00:00Z" })];
    ok(core.pickItem({ category: "insurance", match: /public/i }, both, 5, now)?.id === 3, "the in-date item wins, and another company's item is never used");
    ok(core.resolveSource("declaration", ctx, now).status === "needs" && core.resolveSource("manual", ctx, now).status === "needs", "declarations and typed-in fields always need a person");
    ok(core.resolveSource("profile.legalName", { ...ctx, profile: null }, now).from === "No company profile yet", "no profile, nothing filled");
    ok(core.labelKey("1.1 Full legal name*") === "full legal name" && core.labelKey("Q3: VAT number?") === "vat number", "labels match without their numbering and punctuation");
    ok(core.parseAnchor("SQ!C7")?.sheet === "SQ" && core.parseAnchor("'Part 1'!$D$12")?.cell === "D12" && core.parseAnchor("C7")?.sheet === null && core.parseAnchor("hello") === null, "Excel cells are read");
    ok(core.portalText({ name: "SQ" }, [{ part: "Part 1", label: "Name", value: "X" }, { part: "Part 1", label: "VAT", value: "" }]) === "SQ\n\nPart 1\nName: X\nVAT: [needs an answer]", "copy for the portal lists each answer under its part");
    ok(core.formProgress([{ status: "hub" }, { status: "attached" }, { status: "needs" }, { status: "done" }]).pct === 75, "progress counts everything but Needs you");
    ok(core.STARTERS.sq.fields.every(f => core.isSource(f.source)) && core.STARTERS.tender.fields.every(f => core.isSource(f.source)), "the starter forms only use known sources");
    const ai = await import("../lib/bidAi.ts");
    ok(ai.formPrompt(core.SOURCES, true).includes("Don't fill in any values") && JSON.stringify(ai.formSchema(["manual"])).includes("\"enum\":[\"manual\"]"), "AI only maps fields to Hub facts; it never supplies values");

    // A company with a profile, and the register
    const ent = await db.entity.create({ data: { name: "ZZBF Example Events Ltd", companyProfile: { create: { legalName: "ZZBF Example Events Limited", companyNumber: "09876543", registeredAddress: "Unit 1, Example Road", email: "bids@example.test", turnover: JSON.stringify([{ year: 2025, amount: 1500000 }, { year: 2024, amount: 1300000 }]) } } } });
    entityId = ent.id;
    const day = 86400e3;
    await db.complianceItem.createMany({ data: [
      { entityId: ent.id, category: "insurance", name: "ZZBF Public liability insurance", issuer: "Example Insurer", cover: "£10m public liability", expiresAt: new Date(Date.now() + 200 * day) },
      { entityId: ent.id, category: "insurance", name: "ZZBF Employer's liability insurance", cover: "£10m employer's liability", expiresAt: new Date(Date.now() - 5 * day) },
    ] });

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    const tid = (await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid forms test" }) })).json()).id; ids.push(tid);
    ok((await m(`/api/tenders/${tid}/forms`)).status === 404 && (await f(`/api/tenders/${tid}/forms`)).status === 403 && (await c(`/api/tenders/${tid}/forms`)).status === 403 && [401, 307].includes((await anon(`/api/tenders/${tid}/forms`)).status), "only people who can see the tender open its forms");
    await a(`/api/tenders/${tid}`, { method: "PATCH", body: JSON.stringify({ memberIds: [member.id] }) });
    ok((await m(`/api/tenders/${tid}/forms`, { method: "PATCH", body: JSON.stringify({ bidEntityId: 999999 }) })).status === 400, "you can only bid as one of the group's companies");
    let d = await (await m(`/api/tenders/${tid}/forms`, { method: "PATCH", body: JSON.stringify({ bidEntityId: ent.id }) })).json();
    ok(d.entityId === ent.id, "someone on the bid picks the company we're bidding as");
    ok((await m(`/api/tenders/${tid}/forms`, { method: "POST", body: JSON.stringify({ starter: "nope" }) })).status === 400 && (await m(`/api/tenders/${tid}/forms`, { method: "POST", body: JSON.stringify({ name: "" }) })).status === 400, "a form needs a known starter or a name");
    let res = await m(`/api/tenders/${tid}/forms`, { method: "POST", body: JSON.stringify({ starter: "sq" }) });
    d = await res.json();
    const form = d.forms.find(x => x.id === d.id);
    const fld = label => form.fields.find(x => x.label === label);
    ok(res.status === 201 && fld("Full legal name").value === "ZZBF Example Events Limited" && fld("Full legal name").status === "hub", "the supplier questionnaire fills from the company profile straight away");
    ok(fld("Public liability insurance").status === "attached" && fld("Public liability insurance").complianceItem?.name.startsWith("ZZBF Public"), "in-date insurance is attached from the register");
    ok(fld("Employer's liability insurance").status === "needs" && fld("Employer's liability insurance").from.startsWith("Expired"), "expired insurance needs you");
    ok(fld("VAT number").status === "needs" && fld("Mandatory exclusion grounds").status === "needs", "gaps and declarations need you");

    // A person's answers
    const furl = (field) => `/api/tenders/${tid}/forms/${form.id}/fields/${field.id}`;
    d = await (await m(furl(fld("VAT number")), { method: "PATCH", body: JSON.stringify({ value: "GB123456789" }) })).json();
    let x = d.forms[0].fields.find(y => y.label === "VAT number");
    ok(x.status === "done" && x.value === "GB123456789" && x.updatedBy?.id === member.id, "a typed answer is Filled in, with who filled it");
    d = await (await m(furl(fld("Full legal name")), { method: "PATCH", body: JSON.stringify({ value: "ZZBF Example Events Ltd (trading as Example)" }) })).json();
    await db.companyProfile.update({ where: { entityId: ent.id }, data: { legalName: "ZZBF Renamed Limited", vatNumber: "GB999" } });
    d = await (await m(`/api/tenders/${tid}/forms/refresh`, { method: "POST" })).json();
    x = d.forms[0].fields;
    ok(x.find(y => y.label === "Full legal name").value.includes("trading as") && x.find(y => y.label === "VAT number").value === "GB123456789", "refreshing from the Hub never overwrites a person's answer");
    d = await (await m(furl(fld("Full legal name")), { method: "PATCH", body: JSON.stringify({ refill: true }) })).json();
    ok(d.forms[0].fields.find(y => y.label === "Full legal name").value === "ZZBF Renamed Limited", "Use the Hub's puts the profile's value back");
    d = await (await m(furl(fld("VAT number")), { method: "PATCH", body: JSON.stringify({ value: "" }) })).json();
    ok(d.forms[0].fields.find(y => y.label === "VAT number").value === "GB999", "clearing an answer fills it from the Hub again");
    d = await (await m(furl(fld("Trading address")), { method: "PATCH", body: JSON.stringify({ source: "profile.registeredAddress" }) })).json();
    ok(d.forms[0].fields.find(y => y.label === "Trading address").value === "Unit 1, Example Road", "changing where a field comes from fills it again");
    ok((await m(`/api/tenders/${tid}/forms/${form.id}/fields`, { method: "POST", body: JSON.stringify({ label: "x", source: "nonsense" }) })).status === 400 && (await m(`/api/tenders/${tid}/forms/${form.id}/fields`, { method: "POST", body: JSON.stringify({ label: "x", anchor: "not a cell" }) })).status === 400 && (await m(`/api/tenders/${tid}/forms/${form.id}/fields`, { method: "POST", body: JSON.stringify({ label: "" }) })).status === 400, "a field needs a label, a known source and a real cell");
    d = await (await m(`/api/tenders/${tid}/forms/${form.id}/fields`, { method: "POST", body: JSON.stringify({ label: "Company registration", part: "Extra", source: "profile.companyNumber" }) })).json();
    ok(d.forms[0].fields.at(-1).value === "09876543", "an added field fills from the Hub too");

    // The buyer's Word form, filled in
    ok((await m(`/api/tenders/${tid}/forms/${form.id}/download`)).status === 400, "no download until the buyer's Word or Excel form is linked");
    const row = (p, q) => `<w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>${p}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>${q}</w:t></w:r></w:p></w:tc></w:tr>`;
    const z = new JSZip();
    z.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
    z.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    z.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>${row("1.1 Full legal name*", "")}${row("1.2 Company number", "[insert]")}${row("Public liability insurance", "")}${row("Something else", "keep me")}</w:tbl></w:body></w:document>`);
    const docx = new File([await z.generateAsync({ type: "nodebuffer" })], "SQ form.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const wb0 = new ExcelJS.Workbook(); const ws0 = wb0.addWorksheet("SQ");
    ws0.getCell("B3").value = "Full legal name"; ws0.getCell("B4").value = "Company number";
    const xlsx = new File([Buffer.from(await wb0.xlsx.writeBuffer())], "Pricing.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const fd = new FormData(); fd.append("file", docx); fd.append("file", xlsx); fd.append("file", new File(["PK"], "pack.zip", { type: "application/zip" }));
    d = await (await fetch(BASE + `/api/tenders/${tid}/documents`, { method: "POST", body: fd, headers: { cookie: m.cookie } })).json();
    const wordDoc = d.documents.find(y => y.name === "SQ form.docx"), xlDoc = d.documents.find(y => y.name === "Pricing.xlsx"), zipDoc = d.documents.find(y => y.name === "pack.zip");
    const other = (await (await a("/api/tenders", { method: "POST", body: JSON.stringify({ title: "ZZ Bid forms other" }) })).json()).id; ids.push(other);
    ok((await m(`/api/tenders/${tid}/forms/${form.id}`, { method: "PATCH", body: JSON.stringify({ documentId: 999999 }) })).status === 400, "only this bid's documents can be linked");
    await m(`/api/tenders/${tid}/forms/${form.id}`, { method: "PATCH", body: JSON.stringify({ documentId: wordDoc.id }) });
    res = await m(`/api/tenders/${tid}/forms/${form.id}/download`);
    const out = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
    const xml = await out.file("word/document.xml").async("string");
    const texts = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(y => y[1]);
    ok(res.status === 200 && (res.headers.get("content-disposition") ?? "").includes("attachment") && texts.includes("ZZBF Renamed Limited") && texts.includes("09876543") && texts.some(y => y.startsWith("£10m public liability")), "the Word form downloads with each answer beside its label");
    ok(texts.includes("keep me") && !texts.includes("[insert]") && xml.includes('w:w="4000"'), "anything already in the form, and its layout, is kept");
    await m(`/api/tenders/${tid}/forms/${form.id}`, { method: "PATCH", body: JSON.stringify({ documentId: xlDoc.id }) });
    res = await m(`/api/tenders/${tid}/forms/${form.id}/download`);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(await res.arrayBuffer()));
    ok(res.status === 200 && wb.getWorksheet("SQ").getCell("C3").text === "ZZBF Renamed Limited" && wb.getWorksheet("SQ").getCell("C4").text === "09876543", "the Excel form gets each answer in the cell beside its label");
    const vat = (await (await m(`/api/tenders/${tid}/forms`)).json()).forms[0].fields.find(y => y.label === "VAT number");
    await m(`/api/tenders/${tid}/forms/${form.id}/fields/${vat.id}`, { method: "PATCH", body: JSON.stringify({ anchor: "SQ!E9" }) });
    res = await m(`/api/tenders/${tid}/forms/${form.id}/download`);
    const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(Buffer.from(await res.arrayBuffer()));
    ok(wb2.getWorksheet("SQ").getCell("E9").text === "GB999", "or in the cell named on the field");

    // AI reading (refusals only), and deleting
    ok((await m(`/api/tenders/${tid}/forms/read`, { method: "POST", body: JSON.stringify({ documentId: zipDoc.id }) })).status === 400 && (await m(`/api/tenders/${tid}/forms/read`, { method: "POST", body: JSON.stringify({ documentId: 999999 }) })).status === 400, "AI only reads this bid's PDF, Word or Excel forms");
    ok((await m(`/api/tenders/${other}/forms/${form.id}`, { method: "PATCH", body: JSON.stringify({ name: "x" }) })).status === 404, "a form can only be reached through its own tender");
    ok((await m(`/api/tenders/${tid}/forms/${form.id}`, { method: "DELETE" })).status === 403, "someone on the team can't delete a form");
    d = await (await a(`/api/tenders/${tid}/forms/${form.id}`, { method: "DELETE" })).json();
    ok(d.forms.length === 0 && (await db.bidFormField.count({ where: { formId: form.id } })) === 0, "the lead deletes it with its fields");
    d = await (await m(`/api/tenders/${tid}/forms`, { method: "POST", body: JSON.stringify({ starter: "tender" }) })).json();
    ok(d.forms[0].fields.find(y => y.label === "Name of signatory").status === "needs", "the form of tender leaves the signatory to a person");
  } finally {
    await db.tender.deleteMany({ where: { OR: [{ id: { in: ids } }, { title: { startsWith: "ZZ Bid forms" } }] } }).catch(() => {});
    await db.complianceItem.deleteMany({ where: { name: { startsWith: "ZZBF" } } }).catch(() => {});
    if (entityId) await db.entity.delete({ where: { id: entityId } }).catch(() => {});
  }
});
