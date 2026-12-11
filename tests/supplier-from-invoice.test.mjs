import crypto from "crypto";
import { run } from "./lib.mjs";
import { tidyProposal, termsFrom, matchSupplier, nearSuppliers, checkProposal } from "../lib/supplierFromInvoice.ts";

// New suppliers from emailed invoices (10 Dec 2026): a register supplier is found without asking (same
// name, email or company domain); someone new is added, with the details read off the invoice and checked
// by Finance, when the invoice is filed. Never calls the AI: these invoices have no file to read.
// Own test data (example.test / "SFI Test" names), removed at the end.
export default () => run("supplier-from-invoice", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3], member = users[2];
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { inv: [], sup: [] };
  let ENT = null;
  try {
    ENT = (await db.entity.create({ data: { name: `ZZ Filing Co ${Math.random().toString(36).slice(2, 8)}`, slug: `zz-filing-${Math.random().toString(36).slice(2, 8)}` }, select: { id: true } })).id; // filing needs a company (10 Dec 2026)
    // ── The rules ─────────────────────────────────────────────────────────
    ok(termsFrom("2026-09-30", "2026-10-30") === 30 && termsFrom("2026-09-30", "2026-09-30") === null && termsFrom(null, "2026-10-01") === null, "payment terms come from the invoice and due dates");
    const p = tidyProposal({ name: " Example Boxes Ltd ", email: "Accounts@Example-Boxes.test", website: "www.example-boxes.test", category: "Equipment", sortCode: "123456", accountNumber: "12345678", vatNumber: "GB 123 4567 89" }, { supplier: "Example Boxes", fromAddress: "amy@example-boxes.test", issueDate: "2026-09-30", dueDate: "2026-10-30" });
    ok(p.name === "Example Boxes Ltd" && p.email === "accounts@example-boxes.test" && p.website === "https://www.example-boxes.test" && p.category === "equipment" && p.termsDays === 30 && p.bank.sortCode === "12-34-56", "what was read is tidied");
    ok(tidyProposal({ category: "spaceships" }, { supplier: "X Co", fromAddress: "bad", issueDate: null, dueDate: null }).category === "other", "an unknown category becomes Other, and the sender's address is used only if it's an email");
    const list = [{ id: 1, name: "1st Containers (UK) Ltd", email: "accounts@1stcontainers.test", website: null }, { id: 2, name: "Gmail Person", email: "someone@gmail.com", website: null }, { id: 3, name: "Acme Hire", email: null, website: "https://www.acmehire.test" }];
    ok(matchSupplier({ supplier: "1st Containers", fromAddress: null }, list)?.supplier.id === 1, "the same name without Ltd or (UK) finds them");
    ok(matchSupplier({ supplier: "Someone else", fromAddress: "amy@1stcontainers.test" }, list)?.why.includes("domain"), "the email domain finds them");
    ok(matchSupplier({ supplier: "Someone else", fromAddress: "other@gmail.com" }, list) === null, "a gmail address doesn't");
    ok(matchSupplier({ supplier: "New Co", fromAddress: "bob@acmehire.test" }, list)?.supplier.id === 3, "their website's domain finds them");
    ok(nearSuppliers("1st Containers Hire", list).some(s => s.id === 1), "a similar name is offered as maybe them");
    ok("error" in checkProposal({ name: "" }) && "error" in checkProposal({ name: "X", bank: { sortCode: "12-34", accountNumber: "12345678" } }), "a new supplier needs a name, and half bank details are refused");

    // ── On the Emailed in screen ──────────────────────────────────────────
    const old = await db.supplier.create({ data: { name: `SFI Test Haulage ${tag}`, category: "transport", email: `accounts@sfi-haulage-${tag}.test`, paymentTermsDays: 14 } });
    made.sup.push(old.id);
    const mk = over => db.emailedInvoice.create({ data: { mailbox: "finance", messageId: `sfi-${tag}-${Math.random()}`, attachmentName: "inv.pdf", receivedAt: new Date(), name: "inv.pdf", mime: "application/pdf", size: 0, file: "", net: 100, vat: 20, gross: 120, issueDate: new Date("2026-09-30"), ...over } });
    const a = await login(admin.email);

    const known = await mk({ supplier: "Different Trading Name", fromAddress: `jo@sfi-haulage-${tag}.test`, invoiceNumber: `SFI-1-${tag}` });
    made.inv.push(known.id);
    let r = await a(`/api/emailed-invoices/${known.id}/supplier`);
    let j = await json(r);
    ok(r.status === 200 && j.match?.id === old.id, "an invoice from a register supplier's domain is matched to them");
    r = await a(`/api/emailed-invoices/${known.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ENT, as: "overhead" }) });
    let ci = (await db.emailedInvoice.findUnique({ where: { id: known.id }, select: { companyInvoice: { select: { supplierId: true, dueDate: true, entityId: true } }, filedNote: true } })); const note = ci.filedNote; ci = ci.companyInvoice;
    ok(r.status === 201 && ci?.supplierId === old.id, "and filing links it to them without being asked");
    ok(ci?.dueDate?.toISOString().slice(0, 10) === "2026-10-14", "using their payment terms");
    ok(ci?.entityId === ENT && /· for /.test(note ?? ""), "and it's for the company chosen, which the filed line says");

    const fresh = await mk({ supplier: `SFI Test Boxes ${tag}`, fromAddress: `amy@sfi-boxes-${tag}.test`, invoiceNumber: `SFI-2-${tag}`, dueDate: new Date("2026-10-30") });
    made.inv.push(fresh.id);
    r = await a(`/api/emailed-invoices/${fresh.id}/supplier`);
    j = await json(r);
    ok(r.status === 200 && !j.match && j.proposal?.name === `SFI Test Boxes ${tag}` && j.proposal.termsDays === 30 && j.proposal.email === `amy@sfi-boxes-${tag}.test`, "someone new gets a new supplier ready to check");
    r = await a(`/api/emailed-invoices/${fresh.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ENT, as: "po", newSupplier: { name: `SFI Test Boxes ${tag}`, category: "equipment", termsDays: "30" } }) });
    ok(r.status === 400 && !(await db.supplier.findFirst({ where: { name: `SFI Test Boxes ${tag}` } })), "if filing is refused (no PO picked), nobody is added");
    r = await a(`/api/emailed-invoices/${fresh.id}/file-it`, { method: "POST", body: JSON.stringify({ entityId: ENT, as: "overhead", newSupplier: { name: `SFI Test Boxes ${tag}`, category: "equipment", termsDays: "30", email: `accounts@sfi-boxes-${tag}.test`, vatNumber: "GB123456789", companyNumber: "01234567", address: "1 Example Road, Testtown", bank: { accountName: "SFI Test Boxes", sortCode: "12-34-56", accountNumber: "12345678" } } }) });
    j = await json(r);
    const added = await db.supplier.findFirst({ where: { name: `SFI Test Boxes ${tag}` }, include: { bank: true } });
    if (added) made.sup.push(added.id);
    ok(r.status === 201 && j.addedSupplier?.id === added?.id, "filing adds the new supplier");
    ok(added?.category === "equipment" && added.paymentTermsDays === 30 && added.notes?.includes("VAT reg GB123456789") && added.notes.includes("Company reg 01234567") && added.address === "1 Example Road, Testtown", "with the details from the invoice");
    ok(!!added?.bank && !added.bank.sortCode.includes("123456"), "and their bank details, stored encrypted");
    ci = (await db.emailedInvoice.findUnique({ where: { id: fresh.id }, select: { companyInvoice: { select: { supplierId: true } } } })).companyInvoice;
    ok(ci?.supplierId === added?.id, "and the invoice is linked to them");

    const m = await login(member.email);
    r = await m(`/api/emailed-invoices/${fresh.id}/supplier`);
    ok(r.status === 403, "staff without Finance can't use it");
  } finally {
    const bills = await db.emailedInvoice.findMany({ where: { id: { in: made.inv }, companyInvoiceId: { not: null } }, select: { companyInvoiceId: true } });
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: "SFI Test" } }, { body: { contains: "SFI Test" } }] } }).catch(() => {});
    await db.emailedInvoice.deleteMany({ where: { id: { in: made.inv } } });
    if (bills.length) await db.companyInvoice.deleteMany({ where: { id: { in: bills.map(b => b.companyInvoiceId) } } });
    if (made.sup.length) {
      await db.supplierBankChange.deleteMany({ where: { supplierId: { in: made.sup } } });
      await db.supplierBank.deleteMany({ where: { supplierId: { in: made.sup } } });
      await db.supplier.deleteMany({ where: { id: { in: made.sup } } });
    }
    if (ENT) await db.entity.delete({ where: { id: ENT } }).catch(() => {});
  }
});
