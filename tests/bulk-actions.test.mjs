import { run } from "./lib.mjs";

// Finance bulk actions (6 Dec 2026): mark several invoices paid, approve several supplier invoices,
// download invoices as a spreadsheet, and set several emailed invoices aside. Bulk sending uses the
// one-at-a-time issue and send routes (tested in sales-invoices), so no email is sent here.
export default () => run("bulk-actions", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { ci: [], ei: [] };
  try {
    // ── CSV cells, on their own ──────────────────────────────────────────────
    const C = await import("../lib/csv.ts");
    ok(C.csvCell("=SUM(A1)") === "'=SUM(A1)" && C.csvCell("-5 off") === "'-5 off" && C.csvCell(-5) === "-5", "a text cell that looks like a formula is made safe; real numbers stay numbers");
    ok(C.csvCell('Say "hi", then') === '"Say ""hi"", then"' && C.csvCell(null) === "" && C.csvCell(new Date("2026-12-04T10:00:00Z")) === "2026-12-04", "quotes, commas, blanks and dates");
    ok(C.toCsv(["a", "b"], [[1, "x"]]) === "﻿a,b\r\n1,x\r\n", "a BOM so Excel reads £ right, and Windows line ends");

    // ── Set up ───────────────────────────────────────────────────────────────
    const mk = (over) => db.companyInvoice.create({ data: { description: "BA test", issueDate: new Date("2026-11-20"), ...over } });
    const s1 = await mk({ type: "sales", kind: "invoice", party: "BA Test Client", number: "BA-1", netAmount: 100, vatAmount: 20, status: "sent" });
    const s2 = await mk({ type: "sales", kind: "invoice", party: "BA Test Client", number: "BA-2", netAmount: 50, vatAmount: 10, status: "sent" });
    await db.invoicePayment.create({ data: { invoiceId: s2.id, amount: 20, paidOn: new Date("2026-11-25"), method: "bank" } });
    await db.companyInvoice.update({ where: { id: s2.id }, data: { paidAmount: 20 } });
    const s3 = await mk({ type: "sales", kind: "invoice", party: "BA Test Client", number: "BA-3", netAmount: 10, vatAmount: 2, status: "paid", paidAmount: 12 });
    const s4 = await mk({ type: "sales", kind: "credit", party: "BA Test Client", number: "BA-4", netAmount: 5, vatAmount: 1, status: "sent", creditForId: s1.id });
    const p1 = await mk({ type: "purchase", kind: "invoice", party: "BA Test Supplier", reference: "BAP-1", netAmount: 200, vatAmount: 40, status: "received", approval: "waiting" });
    const p2 = await mk({ type: "purchase", kind: "invoice", party: "BA Test Supplier", reference: "BAP-2", netAmount: 30, vatAmount: 6, status: "received", approval: "queried", approvalNote: "Price?" });
    const p3 = await mk({ type: "purchase", kind: "invoice", party: "BA Test Supplier", reference: "BAP-3", netAmount: 1, vatAmount: 0, status: "received", approval: "approved" });
    made.ci.push(s1.id, s2.id, s3.id, s4.id, p1.id, p2.id, p3.id);

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await send(f, "/api/invoices/bulk", "POST", { action: "paid", ids: [s1.id] })).status === 403, "a freelancer can't use bulk actions");
    ok((await send(m, "/api/invoices/bulk", "POST", { action: "paid", ids: [s1.id] })).status === 403, "nor can staff without Finance");
    ok((await m(`/api/invoices/export?type=sales&ids=${s1.id}`)).status === 403, "or download invoices");
    ok((await send(a, "/api/invoices/bulk", "POST", { action: "paid", ids: [] })).status === 400, "something has to be ticked");
    ok((await send(a, "/api/invoices/bulk", "POST", { action: "nonsense", ids: [s1.id] })).status === 400, "and the action has to be a real one");
    ok((await send(a, "/api/invoices/bulk", "POST", { action: "paid", ids: [s1.id], paidOn: "2099-01-01" })).status === 400, "a payment can't be dated in the future");

    // ── Mark paid ────────────────────────────────────────────────────────────
    let r = await send(a, "/api/invoices/bulk", "POST", { action: "paid", ids: [s1.id, s2.id, s3.id, s4.id], paidOn: "2026-12-04" });
    let d = await json(r);
    ok(r.status === 200 && d.done === 2, "two unpaid invoices are marked paid");
    ok(d.skipped?.length === 2 && d.skipped.some(s => s.why === "already paid") && d.skipped.some(s => s.why === "a credit note"), "a paid one and a credit note are left alone, and it says why");
    const after = await db.companyInvoice.findMany({ where: { id: { in: [s1.id, s2.id] } }, include: { payments: { orderBy: { id: "asc" } } } });
    const a1 = after.find(x => x.id === s1.id), a2 = after.find(x => x.id === s2.id);
    // s1 had a £6 credit note against it, which counts once it's numbered: so £114 was left
    ok(a1.status === "paid" && a1.payments.at(-1).paidOn.toISOString().slice(0, 10) === "2026-12-04" && a1.payments.at(-1).method === "bank", "each gets a bank payment on the day picked");
    ok(a2.status === "paid" && a2.payments.length === 2 && a2.payments[1].amount === 40, "a part-paid one gets just what was left");

    // ── Approve ──────────────────────────────────────────────────────────────
    r = await send(a, "/api/invoices/bulk", "POST", { action: "approve", ids: [p1.id, p2.id, p3.id, s1.id] });
    d = await json(r);
    ok(r.status === 200 && d.done === 2 && d.skipped.length === 2, "waiting and queried supplier invoices are approved; approved and sales ones left alone");
    const ap = await db.companyInvoice.findUnique({ where: { id: p2.id } });
    ok(ap.approval === "approved" && ap.approvedById === admin.id && !!ap.approvedAt, "approved by whoever ticked them");

    // ── Download as a spreadsheet ────────────────────────────────────────────
    r = await a(`/api/invoices/export?type=sales&ids=${s1.id},${s4.id},${p1.id}`);
    let text = await r.text();
    let rows = text.replace(/^﻿/, "").trim().split("\r\n");
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/csv") && (r.headers.get("content-disposition") ?? "").includes("Sales invoices"), "the ticked ones download as a CSV");
    ok(rows[0].startsWith("Invoice no,Kind,Client,Sage ref,Company,") && rows.length === 3, "with a header, and only sales ones on a sales download");
    ok(rows.some(x => x.startsWith("BA-4,Credit note,BA Test Client") && x.includes(",-5,-1,-6,")), "a credit note counts as minus");
    r = await a("/api/invoices/export?type=purchase&q=BA%20Test%20Supplier");
    rows = (await r.text()).replace(/^﻿/, "").trim().split("\r\n");
    ok(rows[0].startsWith("Their invoice no,Kind,Supplier,Company,") && rows.length === 4 && rows.every((x, i) => i === 0 || x.includes(",Approved,")), "or everything matching the search, with its approval");
    r = await a("/api/invoices/search?type=purchase&q=BA%20Test%20Supplier");
    d = await json(r);
    ok(d.total === 3 && d.sums.gross === 277, "the list itself still searches the same way");

    // ── Emailed invoices: set several aside ──────────────────────────────────
    const pdf = Buffer.from("%PDF-1.4\n% bulk test\n").toString("base64");
    const ei = (over) => db.emailedInvoice.create({ data: { mailbox: "finance", messageId: `ba-test-${Math.random()}`, attachmentName: "x.pdf", receivedAt: new Date(), name: "x.pdf", mime: "application/pdf", size: 20, file: pdf, ...over } });
    const e1 = await ei({}), e2 = await ei({}), e3 = await ei({ status: "filed" });
    made.ei.push(e1.id, e2.id, e3.id);
    ok((await send(m, "/api/emailed-invoices/bulk", "POST", { ids: [e1.id], reason: "x" })).status === 403, "only Finance can set emailed invoices aside");
    ok((await send(a, "/api/emailed-invoices/bulk", "POST", { ids: [e1.id, e2.id] })).status === 400, "it needs a reason");
    r = await send(a, "/api/emailed-invoices/bulk", "POST", { ids: [e1.id, e2.id, e3.id], reason: "Statements, not invoices" });
    d = await json(r);
    const eis = await db.emailedInvoice.findMany({ where: { id: { in: [e1.id, e2.id, e3.id] } } });
    ok(r.status === 200 && d.done === 2 && d.skipped === 1, "waiting ones are set aside; a filed one is left alone");
    ok(eis.filter(x => x.status === "set_aside").every(x => x.setAsideReason === "Statements, not invoices" && x.doneById === admin.id) && eis.find(x => x.id === e3.id).status === "filed", "with the reason and who did it");
  } finally {
    if (made.ei.length) await db.emailedInvoice.deleteMany({ where: { id: { in: made.ei } } });
    if (made.ci.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoice.updateMany({ where: { id: { in: made.ci } }, data: { creditForId: null } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }); }
  }
});
