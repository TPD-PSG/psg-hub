import { run } from "./lib.mjs";

// Emailed invoices (5 Dec 2026): invoices from finance@, project.invoices@ and workshop.invoices@ wait
// on Finance until someone checks and files them: overheads, a workshop PO (and its job's costs), a
// job, or a show budget. No mailbox or Claude is touched here: rows are made directly.
export default () => run("emailed-invoices", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { inv: [], ci: [], po: null, job: null, entity: null, prod: null, crew: null, hire: null, prod2: null, sup: null };
  let ENT = null;
  try {
    ENT = (await db.entity.create({ data: { name: `ZZ Filing Co ${Math.random().toString(36).slice(2, 8)}`, slug: `zz-filing-${Math.random().toString(36).slice(2, 8)}` }, select: { id: true } })).id; // filing needs a company (10 Dec 2026)
    // ── The rules, on their own ──────────────────────────────────────────────
    const R = await import("../lib/invoiceInbox.ts");
    ok(R.mailboxesOn({}).length === 0, "no addresses set: no mailbox is read");
    const on = R.mailboxesOn({ FINANCE_INVOICES_MAILBOX: "finance@example.test", WORKSHOP_INVOICES_MAILBOX: "not an address" });
    ok(on.length === 1 && on[0].key === "finance" && on[0].address === "finance@example.test", "only mailboxes with a real address are switched on");
    ok(R.isInvoiceAttachment({ name: "INV-22.pdf", contentType: "application/pdf", size: 50_000 }), "a PDF is an invoice to read");
    ok(R.isInvoiceAttachment({ name: "scan.PDF", contentType: "application/octet-stream", size: 50_000 }), "a PDF sent as octet-stream still counts");
    ok(!R.isInvoiceAttachment({ name: "logo.png", contentType: "image/png", size: 8_000, isInline: true }), "a signature logo isn't");
    ok(!R.isInvoiceAttachment({ name: "photo.png", contentType: "image/png", size: 8_000 }), "a tiny picture isn't");
    ok(R.isInvoiceAttachment({ name: "photo.jpg", contentType: "image/jpeg", size: 400_000 }), "a photo of an invoice is");
    ok(!R.isInvoiceAttachment({ name: "terms.docx", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 50_000 }), "a Word file isn't");
    ok(R.normPo("po 2026/412") === "PO-2026-412" && R.normPo("PO2026-0412") === "PO-2026-412" && R.normPo("Your ref PO-2027-77") === "PO-2027-077", "PO numbers are written our way");
    ok(R.normPo("ABC123") === "ABC123" && R.normPo("") === null, "other references are kept as they are");
    ok(R.defaultFileAs("finance") === "overhead" && R.defaultFileAs("project") === "budget" && R.defaultFileAs("workshop") === "po", "each mailbox files to its own place by default");
    ok(R.netOf({ gross: 120, vat: 20 }) === 100 && R.netOf({ net: 50 }) === 50 && R.netOf({}) === null, "net from net, or gross less VAT");
    const pos = [
      { id: 1, number: "PO-2026-400", supplier: "Timber Co Ltd", status: "ordered", jobId: 1, jobLabel: "J1", total: 300, invoiced: 0 },
      { id: 2, number: "PO-2026-401", supplier: "Timber Co", status: "approved", jobId: 1, jobLabel: "J1", total: 100, invoiced: 0 },
      { id: 3, number: "PO-2026-402", supplier: "Paint Place", status: "ordered", jobId: null, jobLabel: null, total: 100, invoiced: 0 },
      { id: 4, number: "PO-2026-403", supplier: "Timber Co", status: "cancelled", jobId: null, jobLabel: null, total: 100, invoiced: 0 },
    ];
    let picks = R.rankPos({ poNumber: "po 2026 402", supplier: "Timber Co", net: 100 }, pos);
    ok(picks[0]?.id === 3 && picks[0].why === "PO number on the invoice", "the PO number on the invoice comes first");
    ok(picks.slice(1).map(p => p.id).join() === "2,1", "then the same supplier's POs, closest in value first");
    ok(!picks.some(p => p.id === 4), "a cancelled PO is never offered");
    const full = [...pos, { id: 5, number: "PO-2026-404", supplier: "Timber Co", status: "approved", jobId: null, jobLabel: null, total: 100, invoiced: 100 }, { id: 6, number: "PO-2026-405", supplier: "Timber Co", status: "approved", jobId: null, jobLabel: null, total: 100, invoiced: 40 }];
    picks = R.rankPos({ supplier: "Timber Co", net: 60 }, full);
    ok(!picks.some(p => p.id === 5) && picks[0]?.id === 6, "a PO already invoiced in full isn't offered; one with some left still is (11 Dec 2026)");
    picks = R.rankPos({ poNumber: "PO-2026-404", supplier: "Timber Co", net: 60 }, full);
    ok(picks[0]?.id === 5 && /already invoiced in full/.test(picks[0].why), "…unless the invoice quotes its number, when it says it's already invoiced in full");
    ok(R.jobNumberIn(null, "Re: J 2026/41 lights") === "J-2026-041" && R.jobNumberIn("no job here") === null, "a job number on the invoice is spotted");
    ok(R.jobNumberIn("Ref PM-26-4821") === "PM-26-4821" && R.jobNumberIn(null, "tws 26 2614 timber") === "TWS-26-2614" && R.jobNumberIn("NR-26-1050") === "NR-26-1050" && R.jobNumberIn("J-2026-412") === "J-2026-412", "new job numbers are spotted too, and the older style still is");
    ok(R.suggestFileAs("project", { crew: true, job: true, po: true }) === "po" && R.suggestFileAs("project", { crew: true, job: true, po: false }) === "freelancer", "project.invoices@: our PO number on it goes on the PO (a freelancer's too); else someone on the crew list is a freelancer");
    ok(R.suggestFileAs("project", { crew: false, job: true, po: true }) === "po" && R.suggestFileAs("project", { crew: false, job: true, po: false }) === "job", "then a PO, then a job number");
    ok(R.suggestFileAs("project", { crew: false, job: false, po: false }) === "budget" && R.suggestFileAs("finance", { crew: true, job: true, po: true }) === "overhead", "else a show budget; other mailboxes keep their own");
    ok(R.expectedPay({ payRate: 200, payUnit: "day" }) === 200 && R.expectedPay({ payRate: 20, payUnit: "hour", hours: 10 }) === 200 && R.expectedPay({ payRate: 150, payUnit: "job" }) === 150, "a crew job's pay by day, hour or job");
    ok(R.expectedPay({ payRate: 200, payUnit: "day", runDays: JSON.stringify([{ days: 2 }, { days: 1.5 }]) }) === 700, "a run's days count");
    ok(R.expectedPay({ dayRate: 100, startDate: new Date("2026-11-02"), endDate: new Date("2026-11-06") }) === 500 && R.expectedPay({}) === null, "a show booking's day rate for its days; no rate, no amount");

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await f("/api/emailed-invoices")).status === 403, "a freelancer can't see emailed invoices");
    ok((await m("/api/emailed-invoices")).status === 403, "staff without Finance can't either");
    ok((await f("/api/invoice-import", { method: "POST" })).status === 403, "a freelancer can't run the import");
    let r = await a("/api/invoice-import", { method: "POST" });
    let d = await json(r);
    ok(r.status === 200 && d.off === true, "with no mailbox set the import does nothing");

    // ── The waiting list ─────────────────────────────────────────────────────
    const pdf = Buffer.from("%PDF-1.4\n% emailed invoice test\n").toString("base64");
    const mk = (over) => db.emailedInvoice.create({ data: { mailbox: "finance", messageId: `test-${Math.random()}`, attachmentName: "inv.pdf", receivedAt: new Date(), name: "inv.pdf", mime: "application/pdf", size: 30, file: pdf, ...over } });
    const ov = await mk({ supplier: "EI Test Power Co", invoiceNumber: "EI-100", net: 100, vat: 20, gross: 120, summary: "Electricity, November" });
    made.inv.push(ov.id);
    r = await a("/api/emailed-invoices");
    d = await json(r);
    ok(r.status === 200 && d.invoices.some(i => i.id === ov.id) && d.mailboxes.find(b => b.key === "finance")?.waiting >= 1, "it waits on the list, counted under its mailbox");
    r = await a(`/api/emailed-invoices/${ov.id}/file`);
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").includes("pdf") && (await r.text()).startsWith("%PDF"), "the PDF can be viewed");
    ok((await send(a, `/api/emailed-invoices/${ov.id}`, "PATCH", { gross: "lots" })).status === 400, "a total has to be an amount");
    r = await send(a, `/api/emailed-invoices/${ov.id}`, "PATCH", { gross: "£1,200.00", net: 1000, vat: 200, poNumber: "po 2026/9" });
    d = await json(r);
    ok(r.status === 200 && d.invoice.gross === 1200 && d.invoice.poNumber === "PO-2026-009", "what was read can be corrected");
    ok((await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { as: "nowhere" })).status === 400, "it has to go somewhere real");

    // Overheads: onto Purchase invoices
    ok((await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { as: "overhead" })).status === 400, "it has to say which company it's for");
    r = await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { entityId: ENT, as: "overhead" });
    d = await json(r);
    const filedOv = await db.emailedInvoice.findUnique({ where: { id: ov.id }, include: { companyInvoice: true } });
    if (filedOv?.companyInvoiceId) made.ci.push(filedOv.companyInvoiceId);
    ok(r.status === 201 && filedOv.status === "filed" && filedOv.filedAs === "overhead", "an overhead is filed");
    ok(filedOv.companyInvoice?.type === "purchase" && filedOv.companyInvoice.netAmount === 1000 && filedOv.companyInvoice.vatAmount === 200 && filedOv.companyInvoice.party === "EI Test Power Co" && filedOv.companyInvoice.status === "received", "it's on Purchase invoices with its amounts");
    ok((await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { entityId: ENT, as: "overhead" })).status === 409, "it can't be filed twice");
    ok((await send(a, `/api/emailed-invoices/${ov.id}`, "PATCH", { gross: 5 })).status === 400, "a filed invoice can't be changed here");

    // The same invoice again from the same supplier: warned, then allowed
    const again = await mk({ supplier: "EI Test Power Co Ltd", invoiceNumber: "ei-100", net: 1000, vat: 200, gross: 1200 });
    made.inv.push(again.id);
    r = await send(a, `/api/emailed-invoices/${again.id}/file-it`, "POST", { entityId: ENT, as: "overhead" });
    d = await json(r);
    ok(r.status === 409 && d.duplicate === true, "the same invoice number from the same supplier is warned about");
    r = await send(a, `/api/emailed-invoices/${again.id}/file-it`, "POST", { entityId: ENT, as: "overhead", confirmDuplicate: true });
    const ag = await db.emailedInvoice.findUnique({ where: { id: again.id } });
    if (ag?.companyInvoiceId) made.ci.push(ag.companyInvoiceId);
    ok(r.status === 201, "and can still be filed when confirmed");

    // Nominal codes (7 Dec 2026): picked when filing, else the supplier's default
    made.sup = await db.supplier.create({ data: { name: "EI Test Nominal Supplies", defaultNominal: "7700" } });
    const nc1 = await mk({ supplier: "EI Test Nominal Supplies", invoiceNumber: "EI-NC-1", net: 50, vat: 10, gross: 60 });
    const nc2 = await mk({ supplier: "EI Test Nominal Supplies", invoiceNumber: "EI-NC-2", net: 40, vat: 8, gross: 48 });
    made.inv.push(nc1.id, nc2.id);
    d = await json(await a(`/api/emailed-invoices/${nc1.id}`));
    ok(d.supplierNominal === "7700", "the panel is told the supplier's code");
    ok((await send(a, `/api/emailed-invoices/${nc1.id}/file-it`, "POST", { entityId: ENT, as: "overhead", nominalCode: "4321" })).status === 400, "a code not on the nominal list is refused");
    r = await send(a, `/api/emailed-invoices/${nc1.id}/file-it`, "POST", { entityId: ENT, as: "overhead", nominalCode: "7400" });
    let filedNc = await db.emailedInvoice.findUnique({ where: { id: nc1.id }, include: { companyInvoice: true } });
    ok(r.status === 201 && filedNc.companyInvoice?.nominalCode === "7400", "a code picked when filing goes on the purchase invoice");
    r = await send(a, `/api/emailed-invoices/${nc2.id}/file-it`, "POST", { entityId: ENT, as: "overhead", nominalCode: null });
    filedNc = await db.emailedInvoice.findUnique({ where: { id: nc2.id }, include: { companyInvoice: true } });
    ok(r.status === 201 && filedNc.companyInvoice?.nominalCode === "7700" && filedNc.companyInvoice?.supplierId === made.sup.id, "with none picked, the supplier's code is used");

    // Workshop: against a PO, and onto its job's costs
    made.entity = await db.entity.create({ data: { name: "EI test workshop", slug: "ei-test-shop", hasSpace: true } });
    made.job = await db.job.create({ data: { number: "J-2099-951", title: "EI test build", jobType: "workshop", entityId: made.entity.id } });
    made.po = await db.purchaseOrder.create({ data: { number: "PO-2099-951", entityId: made.entity.id, jobId: made.job.id, supplierName: "EI Test Timber", status: "ordered", lines: { create: [{ description: "Ply", quantity: 12, unit: "sheets", unitCost: 40 }] } } });
    const wk = await mk({ mailbox: "workshop", supplier: "EI Test Timber Ltd", invoiceNumber: "T-55", poNumber: "PO-2099-951", net: 400, vat: 80, gross: 480 });
    made.inv.push(wk.id);
    d = await json(await a(`/api/emailed-invoices/${wk.id}`));
    ok(d.suggestedPos?.[0]?.id === made.po.id && d.suggestedPos[0].total === 480, "its PO is suggested first, with the PO's value");
    ok((await send(a, `/api/emailed-invoices/${wk.id}/file-it`, "POST", { entityId: ENT, as: "po" })).status === 400, "filing on a PO needs the PO");
    r = await send(a, `/api/emailed-invoices/${wk.id}/file-it`, "POST", { entityId: ENT, as: "po", purchaseOrderId: made.po.id });
    const fw = await db.emailedInvoice.findUnique({ where: { id: wk.id }, include: { jobCost: true } });
    ok(r.status === 201 && fw.purchaseOrderId === made.po.id, "it's filed against the PO");
    ok(fw.jobCost?.jobId === made.job.id && fw.jobCost.amount === 400 && fw.jobCost.description.includes("PO-2099-951"), "its net is on the job's costs");
    d = await json(await a(`/api/emailed-invoices/${again.id}`));
    ok(d.pos.find(p => p.id === made.po.id)?.invoiced === 400, "the PO shows what's been invoiced on it");
    await db.purchaseOrderLine.updateMany({ where: { poId: made.po.id }, data: { quantity: 10 } });
    d = await json(await a(`/api/emailed-invoices/${again.id}`));
    ok(!d.pos.some(p => p.id === made.po.id) && !d.suggestedPos.some(p => p.id === made.po.id && !/already invoiced in full/.test(p.why)), "once it's invoiced in full, it's no longer offered (11 Dec 2026)");
    d = await json(await a("/api/spaces/ei-test-shop/materials"));
    const mpo = d.pos?.find(p => p.id === made.po.id);
    ok(mpo?.emailedInvoices?.length === 1 && mpo.emailedInvoices[0].invoiceNumber === "T-55", "the workshop's PO list shows the invoice filed on it");

    // A job without a PO
    const jb = await mk({ mailbox: "workshop", supplier: "EI Test Courier", invoiceNumber: "C-1", gross: 60, vat: 10 });
    made.inv.push(jb.id);
    ok((await send(a, `/api/emailed-invoices/${jb.id}/file-it`, "POST", { entityId: ENT, as: "job" })).status === 400, "filing on a job needs the job");
    r = await send(a, `/api/emailed-invoices/${jb.id}/file-it`, "POST", { entityId: ENT, as: "job", jobId: made.job.id });
    const fj = await db.emailedInvoice.findUnique({ where: { id: jb.id }, include: { jobCost: true } });
    ok(r.status === 201 && fj.jobCost?.amount === 50, "a job's cost is the net (gross less VAT)");

    // A show budget: recorded after the matcher has filed it on a spend item
    made.prod = await db.production.create({ data: { name: "EI test show", type: "play", status: "planning" } });
    const line = await db.budgetLine.create({ data: { productionId: made.prod.id, department: "LX", description: "Hire", budgeted: 1000 } });
    const exp = await db.expense.create({ data: { budgetLineId: line.id, description: "Moving lights" } });
    const pj = await mk({ mailbox: "project", supplier: "EI Test Lighting", invoiceNumber: "L-9", gross: 240 });
    made.inv.push(pj.id);
    ok((await send(a, `/api/emailed-invoices/${pj.id}/file-it`, "POST", { entityId: ENT, as: "budget" })).status === 400, "a show budget filing needs the spend item");
    r = await send(a, `/api/emailed-invoices/${pj.id}/file-it`, "POST", { entityId: ENT, as: "budget", expenseId: exp.id });
    d = await json(r);
    ok(r.status === 201 && d.invoice.filedNote.startsWith("EI test show › LX: Hire › Moving lights"), "it records which show, line and item it went on");

    // Split it (16 Dec 2026): one invoice across a job, a PO, a show budget line and overheads
    const sp = await mk({ mailbox: "workshop", supplier: "EI Test Split Co", invoiceNumber: "SP-1", net: 300, vat: 60, gross: 360 });
    made.inv.push(sp.id);
    const spParts = [{ kind: "job", jobId: made.job.id, net: 100, category: "Labour" }, { kind: "po", purchaseOrderId: made.po.id, net: 50 }, { kind: "budget", lineId: line.id, net: 120 }, { kind: "overhead", net: 30 }];
    ok((await send(a, `/api/emailed-invoices/${sp.id}/file-it`, "POST", { entityId: ENT, as: "split", parts: [spParts[0]] })).status === 400, "a split needs two parts or more");
    r = await send(a, `/api/emailed-invoices/${sp.id}/file-it`, "POST", { entityId: ENT, as: "split", parts: spParts.map((x, i) => (i === 3 ? { ...x, net: 29 } : x)) });
    ok(r.status === 400 && /add up/.test((await json(r)).error), "the parts have to add up to the net");
    ok((await send(a, `/api/emailed-invoices/${sp.id}/file-it`, "POST", { entityId: ENT, as: "split", parts: spParts.map((x, i) => (i === 0 ? { ...x, jobId: null } : x)) })).status === 400, "each part has to say where it goes");
    await db.purchaseOrderLine.updateMany({ where: { poId: made.po.id }, data: { unitCost: 100 } }); // room left on it, so it's offered
    const poBefore = (await json(await a(`/api/emailed-invoices/${sp.id}`))).pos.find(p => p.id === made.po.id)?.invoiced;
    r = await send(a, `/api/emailed-invoices/${sp.id}/file-it`, "POST", { entityId: ENT, as: "split", parts: spParts });
    d = await json(r);
    const splits = await db.emailedInvoiceSplit.findMany({ where: { emailedInvoiceId: sp.id }, orderBy: { id: "asc" } });
    ok(r.status === 201 && d.invoice.filedAs === "split" && splits.length === 4 && Math.abs(splits.reduce((x, y) => x + y.vat, 0) - 60) < 0.001 && splits[0].vat === 20, "it's filed in four parts, VAT shared the same way");
    const spCosts = await db.jobCost.findMany({ where: { id: { in: splits.map(x => x.jobCostId).filter(Boolean) } } });
    ok(spCosts.length === 2 && spCosts.some(c => c.amount === 100 && c.category === "Labour") && spCosts.some(c => c.amount === 50), "the job and the PO's job each get their share as a cost");
    const spExp = await db.expense.findUnique({ where: { id: splits[2].expenseId }, include: { documents: true } });
    ok(spExp?.budgetLineId === line.id && spExp.spent === 144 && spExp.committed === 120 && spExp.documents.length === 1, "the show budget gets a spend item for its share, with the invoice attached");
    const spBill = await db.companyInvoice.findUnique({ where: { id: d.invoice.companyInvoiceId ?? (await db.emailedInvoice.findUnique({ where: { id: sp.id } })).companyInvoiceId } });
    ok(spBill?.netAmount === 300 && spBill.approverId == null && !spBill.jobId, "the supplier is paid once, for the whole invoice, with Finance approving");
    const poAfter = (await json(await a(`/api/emailed-invoices/${sp.id}`))).pos.find(p => p.id === made.po.id)?.invoiced ?? 0;
    ok(poBefore != null && Math.abs(poAfter - poBefore - 50) < 0.001, "the PO counts only its share as invoiced");
    await db.purchaseOrderLine.updateMany({ where: { poId: made.po.id }, data: { unitCost: 40 } });

    // Freelancers (project.invoices@): matched to the crew list, filed against a booking
    made.crew = await db.crew.create({ data: { name: "EI Test Freelancer", discipline: "LX", email: "ei-freelancer@example.test" } });
    made.hire = await db.rentalHire.create({ data: { number: "H-2099-951", title: "EI test gig", entityId: made.entity.id, outDate: new Date(), returnDate: new Date() } });
    const cj = await db.crewJob.create({ data: { hireId: made.hire.id, role: "LX tech", date: new Date(), payRate: 220, payUnit: "day" } });
    const off = await db.crewOffer.create({ data: { jobId: cj.id, crewId: made.crew.id, token: `ei-test-${Math.random()}`, status: "booked" } });
    const flag = await db.financeFlag.create({ data: { key: `crew:${off.id}`, entityId: made.entity.id, kind: "crew_pay", hireId: made.hire.id, crewOfferId: off.id, party: "EI Test Freelancer", description: "Crew pay", netAmount: 220 } });
    made.prod2 = await db.production.create({ data: { name: "EI test tour", type: "play", status: "planning" } });
    const pc = await db.productionCrew.create({ data: { crewId: made.crew.id, productionId: made.prod2.id, role: "Production LX", startDate: new Date(), endDate: new Date(Date.now() + 2 * 86400e3), dayRate: 250 } });
    const tourLine = await db.budgetLine.create({ data: { productionId: made.prod2.id, department: "Crew", description: "Production LX", budgeted: 1000 } });
    const tourExp = await db.expense.create({ data: { budgetLineId: tourLine.id, description: "EI Test Freelancer" } });
    const fl = await mk({ mailbox: "project", fromAddress: "EI-Freelancer@example.test", supplier: "EI Test Freelancer", invoiceNumber: "F-1", net: 250 });
    made.inv.push(fl.id);
    d = await json(await a(`/api/emailed-invoices/${fl.id}`));
    ok(d.crew?.id === made.crew.id && d.suggestedAs === "freelancer", "a freelancer's invoice is matched to them by email, and suggested as freelancer");
    const bkHire = d.bookings?.find(b => b.key === `offer:${off.id}`), bkShow = d.bookings?.find(b => b.key === `pcrew:${pc.id}`);
    ok(bkHire?.kind === "hire" && bkHire.expected === 220 && bkHire.flag?.status === "open", "their hire booking is listed with its pay and its open crew-pay flag");
    ok(bkShow?.kind === "show" && bkShow.expected === 750 && bkShow.productionId === made.prod2.id, "and their show booking, at its day rate for its days");
    ok(d.crewList?.some(c => c.id === made.crew.id), "the crew list is there to choose someone else");
    d = await json(await a(`/api/emailed-invoices/crew-bookings?crewId=${made.crew.id}`));
    ok(d.bookings?.length === 2, "bookings can be looked up for whoever is chosen");
    ok((await send(a, `/api/emailed-invoices/${fl.id}/file-it`, "POST", { entityId: ENT, as: "freelancer", crewId: made.crew.id })).status === 400, "filing for a freelancer needs the booking");
    ok((await send(a, `/api/emailed-invoices/${fl.id}/file-it`, "POST", { entityId: ENT, as: "freelancer", crewId: made.crew.id, booking: `pcrew:${pc.id}`, expenseId: exp.id })).status === 400, "a show booking has to go on that show's budget");
    r = await send(a, `/api/emailed-invoices/${fl.id}/file-it`, "POST", { entityId: ENT, as: "freelancer", crewId: made.crew.id, booking: `pcrew:${pc.id}`, expenseId: tourExp.id });
    const ffs = await db.emailedInvoice.findUnique({ where: { id: fl.id } });
    ok(r.status === 201 && ffs.crewId === made.crew.id && ffs.productionCrewId === pc.id && ffs.expenseId === tourExp.id && ffs.filedNote.includes("EI test tour"), "a show booking is recorded against the show's budget item");
    const fh = await mk({ mailbox: "project", fromAddress: "ei-freelancer@example.test", supplier: "EI Test Freelancer", invoiceNumber: "F-2", net: 220 });
    made.inv.push(fh.id);
    r = await send(a, `/api/emailed-invoices/${fh.id}/file-it`, "POST", { entityId: ENT, as: "freelancer", crewId: made.crew.id, booking: `offer:${off.id}` });
    const ffh = await db.emailedInvoice.findUnique({ where: { id: fh.id } }), fflag = await db.financeFlag.findUnique({ where: { id: flag.id } });
    ok(r.status === 201 && ffh.crewOfferId === off.id && ffh.financeFlagId === flag.id && ffh.filedNote.includes("ticked off"), "a hire booking is filed against their crew pay");
    ok(fflag.status === "done" && fflag.reference === "F-2", "and their crew pay is ticked off in Rentals & Crew, with the invoice number");
    // An internal job's invoice on project.invoices@, with its job number on it
    const ij = await mk({ mailbox: "project", supplier: "EI Test Scenic Hire", invoiceNumber: "S-1", poNumber: "Job J-2099-951", net: 90 });
    made.inv.push(ij.id);
    d = await json(await a(`/api/emailed-invoices/${ij.id}`));
    ok(d.suggestedAs === "job" && d.suggestedJobId === made.job.id && !d.crew, "an internal job's invoice is suggested for that job");
    r = await send(a, `/api/emailed-invoices/${ij.id}/file-it`, "POST", { entityId: ENT, as: "job", jobId: made.job.id, category: "Hire" });
    const fij = await db.emailedInvoice.findUnique({ where: { id: ij.id }, include: { jobCost: true } });
    ok(r.status === 201 && fij.jobCost?.category === "Hire" && fij.jobCost.amount === 90, "it goes on the job's costs under the cost type chosen");

    // Setting aside, and putting back
    const st = await mk({ supplier: "EI Test Statement Co", gross: 10 });
    made.inv.push(st.id);
    ok((await send(a, `/api/emailed-invoices/${st.id}`, "PATCH", { action: "set_aside" })).status === 400, "setting aside needs a reason");
    r = await send(a, `/api/emailed-invoices/${st.id}`, "PATCH", { action: "set_aside", reason: "A statement, not an invoice" });
    d = await json(r);
    ok(r.status === 200 && d.invoice.status === "set_aside", "it can be set aside with a reason");
    d = await json(await a("/api/emailed-invoices?status=done"));
    ok(d.invoices.some(i => i.id === st.id) && d.invoices.some(i => i.id === ov.id) && !d.invoices.some(i => i.status === "waiting"), "filed and set-aside invoices show under done");
    // Search (11 Dec 2026)
    d = await json(await a("/api/emailed-invoices?status=done&q=ei%20test%20statement"));
    ok(d.invoices.length >= 1 && d.invoices.every(i => /EI Test Statement/i.test(i.supplier ?? "")) && !d.invoices.some(i => i.id === ov.id), "search finds by who it's from, any case, and leaves out the rest");
    d = await json(await a("/api/emailed-invoices?status=done&q=EI-100"));
    ok(d.invoices.some(i => i.id === ov.id) && !d.invoices.some(i => i.id === st.id), "…by invoice number");
    d = await json(await a("/api/emailed-invoices?status=done&q=%C2%A31%2C200"));
    ok(d.invoices.some(i => i.id === ov.id), "…by amount (£1,200)");
    d = await json(await a("/api/emailed-invoices?status=done&q=A%20statement%2C%20not"));
    ok(d.invoices.some(i => i.id === st.id), "…by why it was set aside");
    d = await json(await a("/api/emailed-invoices?q=EI-100"));
    ok(!d.invoices.some(i => i.id === ov.id), "a filed invoice isn't in the waiting search");
    r = await send(a, `/api/emailed-invoices/${st.id}`, "PATCH", { action: "back" });
    ok(r.status === 200 && (await json(r)).invoice.status === "waiting", "and put back on the waiting list");
  } finally {
    // Every filing makes a purchase invoice waiting for approval (6 Dec 2026), and tells its approvers
    const bills = await db.emailedInvoice.findMany({ where: { id: { in: made.inv }, companyInvoiceId: { not: null } }, select: { companyInvoiceId: true } });
    made.ci.push(...bills.map(b => b.companyInvoiceId));
    await db.notification.deleteMany({ where: { title: { contains: "EI Test" }, link: { startsWith: "/approve-invoices" } } });
    await db.emailedInvoice.deleteMany({ where: { id: { in: made.inv } } });
    if (made.ci.length) await db.companyInvoice.deleteMany({ where: { id: { in: [...new Set(made.ci)] } } });
    if (made.sup) await db.supplier.delete({ where: { id: made.sup.id } });
    if (made.job) await db.jobCost.deleteMany({ where: { jobId: made.job.id } });
    if (made.po) { await db.purchaseOrderLine.deleteMany({ where: { poId: made.po.id } }); await db.purchaseOrder.delete({ where: { id: made.po.id } }); }
    if (made.hire) await db.rentalHire.delete({ where: { id: made.hire.id } });
    if (made.crew) await db.crew.delete({ where: { id: made.crew.id } });
    if (made.prod2) await db.production.delete({ where: { id: made.prod2.id } });
    if (made.job) await db.job.delete({ where: { id: made.job.id } });
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } });
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } });
    if (ENT) await db.entity.delete({ where: { id: ENT } }).catch(() => {});
  }
});
