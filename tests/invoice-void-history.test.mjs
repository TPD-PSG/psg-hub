import { run, BASE } from "./lib.mjs";

// Void instead of delete, every change in an invoice's history, and the supplier's own file on a
// purchase invoice Finance typed in (6 Dec 2026). Made-up suppliers and clients only.
export default () => run("invoice-void-history", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Vh${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const perms = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const made = { runId: null, exportId: null };
  try {
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: false }) } });
    const a = await login(admin.email), m = await login(member.email);
    const detail = async id => json(await a(`/api/invoices/${id}`));
    const actions = d => (d.history ?? []).map(h => h.action);
    const upload = async (id, name, type, bytes) => {
      const fd = new FormData(); fd.append("file", new Blob([bytes], { type }), name);
      return fetch(`${BASE}/api/invoices/${id}/file`, { method: "POST", body: fd, headers: { cookie: a.cookie } });
    };

    // ── A typed-in supplier invoice: created, edited, its file ─────────────
    let r = await send(a, "/api/invoices", "POST", { type: "purchase", party: `${tag} Lamps Ltd`, description: "Lamp hire", netAmount: 100, vatAmount: 20, reference: `${tag}-A` });
    const p1 = await json(r);
    let d = await detail(p1.id);
    ok(r.status === 200 && actions(d).includes("created"), "typing in a supplier invoice notes it was created");
    await send(a, `/api/invoices/${p1.id}`, "PUT", { netAmount: 150, vatAmount: 30, description: "Lamp hire" });
    d = await detail(p1.id);
    const ed = d.history.find(h => h.action === "edited");
    ok(ed && ed.changes.some(c => c.field === "Net" && c.from === "100" && c.to === "150") && ed.changes.some(c => c.field === "VAT") && !ed.changes.some(c => c.field === "Description") && ed.by?.name, "an edit notes each field before and after, and who did it (unchanged fields left out)");
    await send(a, `/api/invoices/${p1.id}`, "PUT", { netAmount: 150, description: "Lamp hire" });
    ok((await detail(p1.id)).history.filter(h => h.action === "edited").length === 1, "saving with nothing changed adds nothing");

    ok(d.fileName == null && !("fileData" in d) && !("fileKey" in d), "no file yet, and the file itself never comes back with the invoice");
    r = await upload(p1.id, "notes.txt", "text/plain", "hello");
    ok(r.status === 400, "their file must be a PDF or photo");
    r = await upload(p1.id, `${tag} invoice.pdf`, "application/pdf", "%PDF-1.4\n% test\n");
    ok(r.status === 201, "Finance adds the supplier's PDF");
    r = await a(`/api/invoices/${p1.id}/file`);
    ok(r.status === 200 && r.headers.get("content-type") === "application/pdf" && (await r.text()).startsWith("%PDF"), "and it opens");
    r = await a(`/api/invoice-approvals/${p1.id}/file`);
    ok(r.status === 200, "approvers see the uploaded file too");
    d = await detail(p1.id);
    ok(d.fileName === `${tag} invoice.pdf` && actions(d).includes("file"), "the invoice shows its file, and the history says it was added");
    ok((await m(`/api/invoices/${p1.id}/file`)).status === 200 && [401, 307].includes((await fetch(`${BASE}/api/invoices/${p1.id}/file`, { redirect: "manual" })).status), "Finance staff can open it; nobody signed out can");

    // ── Only drafts delete; the rest void, with a reason ──────────────────
    r = await send(a, `/api/invoices/${p1.id}`, "DELETE");
    ok(r.status === 409 && /void it instead/.test((await json(r)).error), "a supplier invoice can't be deleted: void it instead");
    ok((await send(m, `/api/invoices/${p1.id}/void`, "POST", { reason: "" })).status === 400, "voiding needs a reason");
    r = await send(m, `/api/invoices/${p1.id}/void`, "POST", { reason: "Entered twice" });
    let j = await json(r);
    ok(r.status === 200 && j.ok && !j.warning, "Finance staff void a supplier invoice");
    d = await detail(p1.id);
    ok(d.status === "void" && d.voidReason === "Entered twice" && d.voidedBy?.name && d.voidedAt && d.history[0].action === "void", "it's kept, marked void, with who, when and why, and in the history");
    ok((await send(a, `/api/invoices/${p1.id}`, "PUT", { description: "x" })).status === 409, "a void invoice can't be changed");
    ok((await send(a, `/api/invoices/${p1.id}/payments`, "POST", { amount: 10 })).status === 409, "or paid");
    ok((await send(a, `/api/invoices/${p1.id}/void`, "POST", { reason: "again" })).status === 409, "or voided again");
    ok((await send(a, `/api/invoices/${p1.id}`, "DELETE")).status === 409, "or deleted");
    ok((await upload(p1.id, "x.pdf", "application/pdf", "%PDF-1.4")).status === 409 && (await send(a, `/api/invoices/${p1.id}/file`, "DELETE")).status === 409, "or have its file changed");
    ok((await send(a, `/api/invoices/${p1.id}`, "PUT", { status: "void" })).status === 409, "Edit can't make something void (it asks why)");

    // Not in the lists or the totals, unless asked for
    const list = async q => json(await a(`/api/invoices/search?type=purchase&q=${tag}${q}`));
    const all = await list(""), voids = await list("&status=void");
    ok(!all.items.some(i => i.id === p1.id) && voids.items.some(i => i.id === p1.id), "the list leaves void ones out; 'Void' shows them");
    const cred = await json(await a("/api/finance/aged?side=creditors"));
    ok(!cred.items.some(i => i.id === p1.id), "void invoices aren't in aged creditors");

    // ── Money against it blocks voiding ───────────────────────────────────
    const p2 = await json(await send(a, "/api/invoices", "POST", { type: "purchase", party: `${tag} Lamps Ltd`, description: "Cable", netAmount: 50, vatAmount: 10, reference: `${tag}-B` }));
    const pay = await json(await send(a, `/api/invoices/${p2.id}/payments`, "POST", { amount: 20, paidOn: new Date().toISOString().slice(0, 10) }));
    r = await send(a, `/api/invoices/${p2.id}/void`, "POST", { reason: "wrong" });
    ok(r.status === 409 && /Payments/.test((await json(r)).error), "it can't be voided while payments are against it");
    await send(a, `/api/invoices/${p2.id}/payments/${pay.payment.id}`, "DELETE");
    d = await detail(p2.id);
    ok(actions(d).includes("payment") && actions(d).includes("payment_removed") && d.history.find(h => h.action === "payment").detail.includes("20.00"), "payments in and out are in the history");

    const ent = await db.entity.create({ data: { name: `${tag} Co` } });
    made.entityId = ent.id;
    await db.companyInvoice.update({ where: { id: p2.id }, data: { entityId: ent.id } });
    const run = await db.paymentRun.create({ data: { number: 900000 + Math.floor(Math.random() * 99999), payOn: new Date(), entityId: ent.id, items: { create: [{ invoiceId: p2.id, amount: 60 }] } } });
    made.runId = run.id;
    r = await send(a, `/api/invoices/${p2.id}/void`, "POST", { reason: "wrong" });
    ok(r.status === 409 && /payment run/.test((await json(r)).error), "or while it's on a payment run");
    await db.paymentRun.delete({ where: { id: run.id } }); made.runId = null;

    const exp = await db.sageExport.create({ data: { byId: admin.id, rows: 1, invoices: 1, payments: 0, summary: "{}", csv: "" } });
    made.exportId = exp.id;
    await db.companyInvoice.update({ where: { id: p2.id }, data: { sageExportId: exp.id } });
    j = await json(await send(a, `/api/invoices/${p2.id}/void`, "POST", { reason: "wrong supplier" }));
    ok(j.ok && /Sage/.test(j.warning ?? ""), "voiding one that's gone to Sage warns to reverse it there too");

    // ── Approval: a void one drops out ────────────────────────────────────
    const p3 = await db.companyInvoice.create({ data: { type: "purchase", party: `${tag} Lamps Ltd`, description: "Gel", netAmount: 10, status: "received", approval: "waiting" } });
    await send(a, `/api/invoices/${p3.id}/void`, "POST", { reason: "not ours" });
    const ap = await json(await a("/api/invoice-approvals?show=waiting&all=1"));
    ok(!ap.invoices.some(i => i.id === p3.id) && (await send(a, `/api/invoice-approvals/${p3.id}`, "POST", { action: "approve" })).status === 409, "a void invoice isn't waiting for approval and can't be approved");

    // ── Sales: drafts delete; issued ones are admin-only to void ──────────
    const draft = await json(await send(a, "/api/invoices", "POST", { type: "sales", party: `${tag} Lyric Ltd`, description: "Crew", netAmount: 100, vatAmount: 20 }));
    ok((await send(a, `/api/invoices/${draft.id}/void`, "POST", { reason: "test" })).status === 400, "a draft isn't voided: it's deleted");
    ok((await send(m, `/api/invoices/${draft.id}`, "DELETE")).status === 200, "Finance staff delete a draft");

    const s1 = await db.companyInvoice.create({ data: { type: "sales", party: `${tag} Lyric Ltd`, description: "Crew", number: `${tag}-1`, status: "sent", netAmount: 100, vatAmount: 20, issueDate: new Date() } });
    const cn = await db.companyInvoice.create({ data: { type: "sales", kind: "credit", creditForId: s1.id, party: `${tag} Lyric Ltd`, description: "Credit", number: `${tag}-2`, status: "sent", netAmount: 50, vatAmount: 10 } });
    await send(a, `/api/invoices/${s1.id}`, "PUT", { notes: "settle" }); // works out what's credited
    ok((await db.companyInvoice.findUnique({ where: { id: s1.id } })).paidAmount === 60, "(set-up: the credit note counts against the invoice)");
    ok((await send(m, `/api/invoices/${s1.id}/void`, "POST", { reason: "wrong client" })).status === 403, "only an admin can void an issued sales invoice");
    r = await send(a, `/api/invoices/${s1.id}/void`, "POST", { reason: "wrong client" });
    ok(r.status === 409 && /Credit note/.test((await json(r)).error), "it can't be voided while a credit note is against it");
    ok((await json(await send(a, `/api/invoices/${cn.id}/void`, "POST", { reason: "raised by mistake" }))).ok, "the admin voids the credit note");
    const s1b = await db.companyInvoice.findUnique({ where: { id: s1.id } });
    ok(s1b.paidAmount === 0 && actions(await detail(s1.id)).includes("credited"), "the voided credit note stops counting against its invoice, and the invoice's history says so");
    ok((await json(await send(a, `/api/invoices/${s1.id}/void`, "POST", { reason: "wrong client" }))).ok, "then the invoice itself can be voided");
    ok((await send(a, `/api/invoices/${s1.id}/credit`, "POST", {})).status === 409, "a void invoice can't be credited");
    ok((await send(a, `/api/invoices/${s1.id}/send`, "POST", { to: "accounts@example.test" })).status === 409, "or sent");
    const owed = await json(await a("/api/finance/aged?side=debtors"));
    ok(!owed.items.some(i => i.id === s1.id), "void sales invoices aren't in aged debtors");

    // ── Bulk "mark paid" skips void ones ──────────────────────────────────
    j = await json(await send(a, "/api/invoices/bulk", "POST", { action: "paid", ids: [s1.id] }));
    ok(j.done === 0 && j.skipped[0]?.why === "void", "marking paid with others skips a void one");
  } finally {
    await db.companyInvoice.deleteMany({ where: { party: { contains: tag }, kind: "credit" } });
    await db.companyInvoice.deleteMany({ where: { party: { contains: tag } } });
    if (made.runId) await db.paymentRun.delete({ where: { id: made.runId } }).catch(() => null);
    if (made.exportId) await db.sageExport.delete({ where: { id: made.exportId } }).catch(() => null);
    if (made.entityId) await db.entity.delete({ where: { id: made.entityId } }).catch(() => null);
    await db.user.update({ where: { id: member.id }, data: { permissions: perms } }).catch(() => {});
  }
});
