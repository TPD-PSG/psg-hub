import { run, BASE } from "./lib.mjs";

// A client's page, stage 2 (13 Dec 2026): quotes and jobs, money summary (Finance only), notes and
// activity, files, and the page's new address under /clients.
export default () => run("client-page", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  // The member gets Business Development while this runs (changing clients needs it); put back after
  const was = (await db.user.findUnique({ where: { email: member.email }, select: { permissions: true } })).permissions;
  await db.user.update({ where: { email: member.email }, data: { permissions: JSON.stringify({ modules: ["productions", "bd"], allProductions: false }) } });
  const a = await login(admin.email), m = await login(member.email), cl = await login(client.email);
  const json = r => r.json().catch(() => ({}));
  const made = { client: [], ci: [], quote: [], job: [] };
  try {
    const S = await import("../lib/clientSummaryCore.ts");
    const d = s => new Date(s);
    const ps = S.paidSummary([
      { kind: "invoice", number: "1", issueDate: d("2026-10-01"), createdAt: d("2026-10-01"), gross: 120, paidAmount: 120, payments: [{ amount: 120, paidOn: d("2026-10-31"), kind: "payment" }] },
      { kind: "invoice", number: "2", issueDate: d("2026-11-01"), createdAt: d("2026-11-01"), gross: 60, paidAmount: 60, payments: [{ amount: 60, paidOn: d("2026-11-11") }] },
      { kind: "invoice", number: "3", issueDate: d("2026-05-01"), createdAt: d("2026-05-01"), gross: 50, paidAmount: 50, payments: [{ amount: 50, paidOn: d("2026-12-01"), kind: "write_off" }] },
      { kind: "invoice", number: "4", issueDate: d("2026-11-20"), createdAt: d("2026-11-20"), gross: 100, paidAmount: 40, payments: [{ amount: 40, paidOn: d("2026-12-05"), kind: "payment" }] },
    ], d("2026-12-13"));
    ok(ps.paidThisYear === 220, "paid this year counts payments, not write-offs");
    ok(ps.avgDaysToPay === 20 && ps.paidCount === 2, "days to pay averages invoices paid in full by payment (30 and 10 days → 20)");
    const tl = S.timeline([{ at: "2026-01-01", kind: "note", text: "a" }, { at: "2026-03-01", kind: "quote", text: "b" }, { at: "", kind: "x", text: "c" }]);
    ok(tl.length === 2 && tl[0].text === "b", "the activity log is newest first and skips undated events");

    // ── Set up ──
    const tag = Date.now().toString(36).slice(-5);
    const c = await db.client.create({ data: { name: `ZZ Example Page ${tag}`, type: "other" } });
    made.client.push(c.id);
    const past = new Date(Date.now() - 20 * 86400000);
    const q = await db.quote.create({ data: { number: `ZZQ-${tag}`, title: "ZZ Example quote", status: "sent", sentAt: past, clientId: c.id, vatRate: 20, lines: { create: [{ description: "ZZ line", quantity: 2, unitPrice: 150, unitCost: 100 }] } } });
    made.quote.push(q.id);
    const j = await db.job.create({ data: { number: `ZZJ-${tag}`, title: "ZZ Example job", clientId: c.id } });
    made.job.push(j.id);
    const inv = await db.companyInvoice.create({ data: { type: "sales", kind: "invoice", party: c.name, clientId: c.id, number: `ZZP${tag}`, description: "ZZ", issueDate: past, dueDate: new Date(past.getTime() + 7 * 86400000), status: "sent", netAmount: 500, vatAmount: 100 } });
    made.ci.push(inv.id);

    // ── The page's data ──
    let data = await json(await a(`/api/clients/${c.id}`));
    ok(data.quotes?.some(x => x.id === q.id && x.total === 300) && data.jobs?.some(x => x.id === j.id), "the client's quotes (net total) and jobs come with the page");
    ok(data.money && data.money.owed === 600 && data.money.overdue === 600, "Finance see what they owe and what's overdue");
    ok(data.activity?.some(e => e.kind === "quote" && e.text.includes(q.number)) && data.activity?.some(e => e.kind === "invoice" && e.text.includes(inv.number)), "the activity log shows the quote sent and invoice issued");
    const md = await json(await m(`/api/clients/${c.id}`));
    ok(md.id === c.id && md.money === null && md.quotes?.length === 1, "staff without Finance see quotes but no money summary");
    ok((await cl(`/api/clients/${c.id}/notes`)).status === 403 && (await cl(`/api/clients/${c.id}/files`)).status === 403, "client logins can't see notes or files");

    // ── Notes ──
    let r = await m(`/api/clients/${c.id}/notes`, { method: "POST", body: JSON.stringify({ kind: "call", text: "ZZ Example call about the tour" }) });
    const note = await json(r);
    ok(r.status === 201 && note.kind === "call", "staff can add a note (a call)");
    ok((await m(`/api/clients/${c.id}/notes`, { method: "POST", body: JSON.stringify({ text: "  " }) })).status === 400, "an empty note is refused");
    data = await json(await a(`/api/clients/${c.id}`));
    ok(data.activity?.[0]?.noteId === note.id || data.activity?.some(e => e.noteId === note.id), "the note shows in the activity log");
    const other = await a(`/api/clients/${c.id}/notes`, { method: "POST", body: JSON.stringify({ text: "ZZ Example admin note" }) }).then(json);
    ok((await m(`/api/client-notes/${other.id}`, { method: "DELETE" })).status === 403, "someone else's note can't be deleted (unless admin)");
    ok((await m(`/api/client-notes/${note.id}`, { method: "DELETE" })).status === 200, "your own note can be deleted");

    // ── Files ──
    const fd = new FormData();
    fd.set("kind", "contract");
    fd.append("files", new Blob(["%PDF-1.4 ZZ example"], { type: "application/pdf" }), "zz-example-contract.pdf");
    r = await fetch(`${BASE}/api/clients/${c.id}/files`, { method: "POST", body: fd, headers: { cookie: m.cookie } });
    const files = await json(r);
    const f = Array.isArray(files) ? files.find(x => x.name === "zz-example-contract.pdf") : null;
    ok(r.status === 201 && f?.kind === "contract", "staff can upload a contract");
    const bad = new FormData();
    bad.set("kind", "other");
    bad.append("files", new Blob(["<html>"], { type: "text/html" }), "zz.html");
    ok((await fetch(`${BASE}/api/clients/${c.id}/files`, { method: "POST", body: bad, headers: { cookie: m.cookie } })).status === 400, "web pages can't be uploaded");
    r = await a(`/api/client-files/${f?.id}`);
    ok(r.status === 200 && (await r.text()).includes("ZZ example"), "the file opens");
    ok((await cl(`/api/client-files/${f?.id}`)).status === 403, "client logins can't open it");
    ok((await m(`/api/client-files/${f?.id}`, { method: "DELETE" })).status === 200, "the person who added it can delete it");

    // ── The page ──
    const page = await (await a(`/clients/${c.id}`, { headers: { accept: "text/html" } })).text();
    ok(page.includes("Notes and activity") && page.includes("ZZ Example quote") && page.includes("Statement"), "the page shows notes and activity, quotes and the statement button");
  } catch (e) {
    results.push(`FAIL  client-page crashed: ${e.message || String(e).slice(0, 300)}`);
  } finally {
    await db.user.update({ where: { email: member.email }, data: { permissions: was } });
    await db.clientFile.deleteMany({ where: { clientId: { in: made.client } } });
    await db.clientNote.deleteMany({ where: { clientId: { in: made.client } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    await db.quote.deleteMany({ where: { id: { in: made.quote } } });
    await db.job.deleteMany({ where: { id: { in: made.job } } });
    await db.client.deleteMany({ where: { id: { in: made.client } } });
  }
});
