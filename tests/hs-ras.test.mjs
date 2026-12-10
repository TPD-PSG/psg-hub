import JSZip from "jszip";
import { run, BASE } from "./lib.mjs";

// Group Health & Safety, stage 3 (10 Dec 2026): the risk assessment register and editor. Refs by
// company, the editor's checks (Medium needs a real action with an owner and date, severity can't
// drop without a reason, every field filled), sign-off (assessor then someone else countersigns; still
// High needs an admin), who must read it, review and archive, Needs you, and the TWS Word import.
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==";

// A Word file in the TWS RAMS 26 layout (only the parts the importer reads)
const cell = (...paras) => `<w:tc>${paras.map(p => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("")}</w:tc>`;
const row = (...cells) => `<w:tr>${cells.join("")}</w:tr>`;
const tbl = (...rows) => `<w:tbl>${rows.join("")}</w:tbl>`;
function ramsXml(n, title) {
  return `<w:document><w:body>${tbl(row(cell(""), cell("Risk Assessment"), cell(`TWS - ${n}.01`)))}${tbl(
    row(cell("Activity/Operation"), cell(title), cell("VENUE"), cell("ZZ Workshop")),
    row(cell("Description of activities")), row(cell(`${title} in the workshop`)),
    row(cell("Who is affected by this operation?")), row(cell("Employees"), cell("Y"), cell("Contractors"), cell("Y"), cell("Public"), cell(""), cell("Visitors"), cell("N")),
    row(cell("Description of hazards"), cell("Likelihood"), cell("Severity")),
    row(cell("Before Precautions"), cell("Moving", "Lifting"), cell("4"), cell("5"), cell("20"), cell("HIGH")),
    row(cell("Recommended precautions")), row(cell("Trained operator only", "Banksman for every lift")),
    row(cell("Description of hazards"), cell("Likelihood")),
    row(cell("After Precautions"), cell("Moving", "Lifting"), cell("2"), cell("4"), cell("8"), cell("MEDIUM")),
    row(cell("Details of further action required")), row(cell("Refresher training"), cell("Annually")),
  )}${tbl(row(cell("Assessed by"), cell("ZZ"), cell("Position"), cell(""), cell("Signed"), cell("ZZ"), cell("Date"), cell("01.07.26")))}${tbl(row(cell("Venue Manager"), cell(""), cell("Counter Signed"), cell(""), cell("Date"), cell("")))}</w:body></w:document>`;
}
async function docx(n, title) {
  const z = new JSZip();
  z.file("word/document.xml", ramsXml(n, title));
  z.file("word/footer1.xml", `<w:ftr><w:p><w:r><w:t>Issue No 01: TWS ${n}.01 Review Date: JAN </w:t></w:r><w:r><w:t>2099</w:t></w:r></w:p></w:ftr>`);
  return z.generateAsync({ type: "uint8array" });
}

export default () => run("hs-ras", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const made = { ras: [], role: null };
  const send = (who, path, method, body) => who(path, { method, body: JSON.stringify(body) });
  const tws = await db.hsCompany.findUnique({ where: { code: "TWS" } });
  try {
    const core = await import("../lib/hsRaCore.ts");
    ok(core.nextRef("TWS", ["TWS 36.01", "TWS 07.02", "STO 50.01"]) === "TWS 37.01" && core.nextRef("STO", []) === "STO 01.01", "refs run per company: TWS 37.01 after TWS 36");
    const good = { hazard: "Load falls", effects: "Crush", likelihood: 4, severity: 5, controls: "Banksman", furtherAction: null, revisedLikelihood: 1, revisedSeverity: 5, actionOwner: null, actionDue: null, severityReason: null };
    const ra = { title: "X", location: "Yard", description: "Lifting", affected: Object.fromEntries(core.AFFECTED.map(a => [a.key, false])), hazards: [good] };
    ok(core.signOffProblems(ra).length === 0, "a finished one passes the checks");
    ok(core.signOffProblems({ ...ra, affected: {} }).some(p => /yes or no/.test(p.text)), "who is affected must be answered");
    const medium = { ...good, revisedLikelihood: 2, revisedSeverity: 5 };
    ok(core.signOffProblems({ ...ra, hazards: [{ ...medium, furtherAction: "Monitor daily", actionOwner: "[Name]", actionDue: "2099-01-01" }] }).some(p => /still Medium/.test(p.text)), "still Medium: 'Monitor' alone isn't a further action");
    ok(core.signOffProblems({ ...ra, hazards: [{ ...medium, furtherAction: "Fit twist-locks", actionOwner: null, actionDue: "2099-01-01" }] }).some(p => /owner/.test(p.text)) && core.signOffProblems({ ...ra, hazards: [{ ...medium, furtherAction: "Fit twist-locks", actionOwner: "[Name]", actionDue: "2099-01-01" }] }).length === 0, "and it needs an owner and a date");
    ok(core.signOffProblems({ ...ra, hazards: [{ ...good, revisedSeverity: 3, revisedLikelihood: 1 }] }).some(p => /severity drops/.test(p.text)) && core.signOffProblems({ ...ra, hazards: [{ ...good, revisedSeverity: 3, revisedLikelihood: 1, severityReason: "Guard removes the hazard" }] }).length === 0, "severity can't drop after controls without a reason");
    ok(core.stillHigh([{ ...good, revisedLikelihood: 4, revisedSeverity: 4 }]) && !core.stillHigh([good]), "still HIGH after controls is spotted (16)");
    const imp = await import("../lib/hsRaImport.ts");
    const p = imp.parseRamsXml(ramsXml(34, "Use of a telehandler"), "Review Date: JAN 2099");
    ok(p.ref === "TWS 34.01" && p.title === "Use of a telehandler" && p.location === "ZZ Workshop" && p.hazard.likelihood === 4 && p.hazard.revisedSeverity === 4 && p.hazard.controls === "Trained operator only\nBanksman for every lift", "the Word layout is read: ref, activity, scores and control measures");
    ok(p.affected.employees === true && p.affected.visitors === false && !("public" in p.affected) && p.assessedName === "ZZ" && p.assessedAt?.toISOString().slice(0, 10) === "2026-07-01" && p.reviewDue?.getUTCFullYear() === 2099, "a blank answer stays blank; Y/N, the assessor, date and review date come across");
    let threw = false; try { imp.parseRamsXml("<w:document></w:document>"); } catch { threw = true; }
    ok(threw, "a file that isn't a risk assessment is turned away");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    ok((await f("/api/hs/ras")).status === 403 && (await c("/api/hs/ras")).status === 403, "freelancers and clients don't see the register");
    ok((await send(m, "/api/hs/ras", "POST", { companyId: tws.id, title: "ZZ Saw" })).status === 403, "a member who isn't an H&S lead can't add one");
    let r = await send(a, "/api/hs/ras", "POST", { companyId: tws.id, title: "ZZ Container stacking" });
    const one = await json(r); made.ras.push(one.id);
    ok(r.status === 201 && /^TWS \d{2}\.01$/.test(one.ref), `an admin adds one with the next TWS ref (${one.ref})`);
    r = await send(a, "/api/hs/ras", "POST", { companyId: tws.id, title: "ZZ Yard traffic", toWrite: true });
    const later = await json(r); made.ras.push(later.id);
    let reg = await json(await m("/api/hs/ras"));
    ok(reg.ras.find(x => x.id === later.id)?.display === "to_write" && reg.ras.find(x => x.id === one.id)?.display === "draft", "the register shows it as Draft and the other as To write");

    // Write it, then sign
    const body = { title: "ZZ Container stacking", location: "ZZ yard", description: "Lifting containers", affected: Object.fromEntries(core.AFFECTED.map(x => [x.key, x.key !== "public"])), hazards: [{ ...good, effects: "" }] };
    ok((await send(m, `/api/hs/ras/${one.id}`, "PUT", body)).status === 403, "members who aren't leads can't change it");
    ok((await send(a, `/api/hs/ras/${one.id}`, "PUT", { ...body, hazards: [{ ...good, likelihood: 9 }] })).status === 400, "scores are 1 to 5");
    ok((await send(a, `/api/hs/ras/${one.id}`, "PUT", body)).status === 200, "an admin saves the draft");
    r = await send(a, `/api/hs/ras/${one.id}/sign`, "POST", { as: "assessor", signature: SIG, position: "Director" });
    ok(r.status === 400 && /possible harm/.test((await json(r)).error), "it can't be signed with a field empty");
    await send(a, `/api/hs/ras/${one.id}`, "PUT", { ...body, hazards: [good] });
    ok((await send(a, `/api/hs/ras/${one.id}/sign`, "POST", { as: "countersign", signature: SIG, position: "Director" })).status === 409, "it can't be countersigned before the assessor signs");
    ok((await send(a, `/api/hs/ras/${one.id}/sign`, "POST", { as: "assessor", signature: SIG, position: "Director" })).status === 200, "the assessor signs it");
    ok((await send(a, `/api/hs/ras/${one.id}/sign`, "POST", { as: "countersign", signature: SIG, position: "Director" })).status === 409, "the assessor can't countersign their own");

    // The member becomes TWS's H&S lead (stage 2's organisation table) and countersigns
    made.role = await db.hsRole.create({ data: { title: "ZZ TWS lead", userId: member.id, companyId: tws.id, sortOrder: 99 } });
    await send(a, `/api/hs/ras/${one.id}/readers`, "PUT", { readers: [{ userId: member.id, position: "Workshop" }, { name: "[Operator A]", position: "Telehandler operator" }] });
    ok((await send(m, `/api/hs/ras/${one.id}/sign`, "POST", { as: "countersign", signature: SIG, position: "TWS lead" })).status === 200, "TWS's H&S lead countersigns it");
    let d = await json(await m(`/api/hs/ras/${one.id}`));
    ok(d.ra.status === "current" && new Date(d.ra.reviewDue) > new Date(Date.now() + 360 * 864e5) && d.ra.readers.length === 2, "it's in force, due for review in a year, with two to read it");
    ok((await send(a, `/api/hs/ras/${one.id}`, "PUT", body)).status === 409, "one in force can't be edited without starting a review");
    let ov = await json(await m("/api/hs/overview"));
    ok(ov.needs.some(n => n.what === `Read and sign ${one.ref}`), "Needs you asks the member to read and sign it");
    ok((await send(m, `/api/hs/ras/${one.id}/readers`, "POST", {})).status === 400 && (await send(m, `/api/hs/ras/${one.id}/readers`, "POST", { confirm: true })).status === 200, "they tick and sign");
    const op = d.ra.readers.find(x => x.name === "[Operator A]");
    ok((await send(m, `/api/hs/ras/${one.id}/readers`, "PATCH", { readerId: op.id, signedOn: "2026-12-01" })).status === 200, "a lead records a paper signature");
    reg = await json(await m("/api/hs/ras"));
    const row1 = reg.ras.find(x => x.id === one.id);
    ok(row1.display === "signed" && row1.read === 2 && row1.readers === 2 && row1.before === 20 && row1.after === 5, "register: Signed, 2 of 2 read, 20 before and 5 after");
    ov = await json(await m("/api/hs/overview"));
    ok(!ov.needs.some(n => n.what === `Read and sign ${one.ref}`), "and it leaves their Needs you");

    // Review: back to draft, signatures cleared
    ok((await send(m, `/api/hs/ras/${one.id}/status`, "POST", { action: "review" })).status === 200, "the lead starts a review");
    d = await json(await a(`/api/hs/ras/${one.id}`));
    ok(d.ra.status === "draft" && !d.ra.assessedAt && !d.ra.counterAt && d.ra.readers.every(x => !x.signedAt), "a review clears both signatures and the read signatures");

    // Still HIGH after controls: only an admin countersigns
    r = await send(a, "/api/hs/ras", "POST", { companyId: tws.id, title: "ZZ Telehandler" });
    const hi = await json(r); made.ras.push(hi.id);
    await send(m, `/api/hs/ras/${hi.id}`, "PUT", { ...body, title: "ZZ Telehandler", hazards: [{ ...good, revisedLikelihood: 4, revisedSeverity: 5, furtherAction: "Replace the forks", actionOwner: "[Name]", actionDue: "2099-01-01" }] });
    ok((await send(m, `/api/hs/ras/${hi.id}/sign`, "POST", { as: "assessor", signature: SIG, position: "TWS lead" })).status === 200, "a lead can sign a still-HIGH one as assessor");
    ov = await json(await a("/api/hs/overview"));
    ok(ov.needs.some(n => n.what.startsWith(`Countersign ${hi.ref}`) && n.tone === "red"), "Needs you asks a director to countersign it");
    reg = await json(await a("/api/hs/ras"));
    ok(reg.ras.find(x => x.id === hi.id)?.display === "assessed", "register: waiting for its countersignature");
    ok((await send(a, `/api/hs/ras/${hi.id}/sign`, "POST", { as: "countersign", signature: SIG, position: "Director" })).status === 200, "an admin countersigns it");
    reg = await json(await a("/api/hs/ras"));
    ok(reg.ras.find(x => x.id === hi.id)?.display === "still_high", "and the register flags it Still HIGH");

    // Archive and delete
    ok((await send(a, `/api/hs/ras/${hi.id}`, "DELETE")).status === 409, "one in force can't be deleted");
    ok((await send(a, `/api/hs/ras/${hi.id}/status`, "POST", { action: "archive" })).status === 200 && (await send(a, `/api/hs/ras/${later.id}`, "DELETE")).status === 200, "it's archived instead; a To write one can be deleted");
    made.ras = made.ras.filter(x => x !== later.id);

    // Word import
    const n = 90 + Math.floor(Math.random() * 9);
    await db.hsRiskAssessment.deleteMany({ where: { ref: `TWS ${n}.01` } });
    const fd = new FormData();
    fd.append("companyId", String(tws.id));
    fd.append("files", new Blob([await docx(n, "ZZ Imported telehandler")]), `${n} ZZ TELEHANDLER.docx`);
    fd.append("files", new Blob([new Uint8Array([1, 2, 3])]), "notes.docx");
    const post = who => fetch(`${BASE}/api/hs/ras/import`, { method: "POST", body: fd, headers: { cookie: who.cookie } });
    ok((await post(m)).status === 200, "a lead can import");
    let res = await json(await post(m)); // second time: already there
    const imported = await db.hsRiskAssessment.findUnique({ where: { ref: `TWS ${n}.01` }, include: { hazards: true } });
    if (imported) made.ras.push(imported.id);
    ok(imported?.status === "current" && imported.assessedName === "ZZ" && !imported.counterAt && imported.hazards.length === 1 && imported.hazards[0].likelihood === 4 && imported.importedFrom?.endsWith(".docx"), "the Word file comes in signed on paper, waiting for a countersignature");
    ok(res.results.find(x => x.ref === `TWS ${n}.01`)?.ok === false && res.results.find(x => x.file === "notes.docx")?.ok === false, "a second import leaves it alone, and a file that isn't Word is skipped");
    r = await send(a, `/api/hs/ras/${imported.id}/sign`, "POST", { as: "countersign", signature: SIG, position: "Director" });
    ok(r.status === 400, "it can't be countersigned until the blanks (possible harm, who's affected) are filled");

    for (const url of ["/health-safety/risk-assessments", `/health-safety/risk-assessments/${one.id}`]) { const res2 = await m(url); ok(res2.status === 200 && (await res2.text()).includes("ZZ Container stacking"), `${url} opens for staff`); }
  } finally {
    if (made.ras.length) await db.hsRiskAssessment.deleteMany({ where: { id: { in: made.ras } } });
    await db.hsRiskAssessment.deleteMany({ where: { title: { startsWith: "ZZ " } } });
    if (made.role) await db.hsRole.deleteMany({ where: { id: made.role.id } });
    await db.notification.deleteMany({ where: { kind: "hs_ra" } }).catch(() => null);
  }
});
