import { run } from "./lib.mjs";

// Tidying clients, stage 3 (13 Dec 2026): look-alikes, merging one client into another (admins), "different
// companies", and the Companies House check's "checked" mark. Never calls Companies House.
export default () => run("client-tidy", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const was = (await db.user.findUnique({ where: { email: member.email }, select: { permissions: true } })).permissions;
  await db.user.update({ where: { email: member.email }, data: { permissions: JSON.stringify({ modules: ["productions", "bd"], allProductions: false }) } });
  const a = await login(admin.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const made = { client: [], opp: [], quote: [], job: [], ci: [], prod: [] };
  try {
    const C = await import("../lib/clientMergeCore.ts");
    ok(C.lookAlike({ id: 1, name: "Hackney Empire Ltd" }, { id: 2, name: "The Hackney Empire Limited" }) !== null, "Ltd / Limited / The don't stop a match");
    ok(C.lookAlike({ id: 1, name: "Tuckshop Theatricals" }, { id: 2, name: "Tuckshop Theatrical" }) === "names nearly the same", "a one-letter slip is a look-alike");
    ok(C.lookAlike({ id: 1, name: "Royal Court" }, { id: 2, name: "Royal Albert Hall" }) === null, "different names aren't");
    ok(C.lookAlike({ id: 1, name: "ABC", companyNumber: "01234567" }, { id: 2, name: "XYZ", companyNumber: "01234567" }) === "same company number", "the same company number is a look-alike");
    const mf = C.mergedFields({ id: 1, name: "A", billingEmail: "a@example.test", accountRef: "AAA", notes: "one" }, { id: 2, name: "B", billingEmail: "b@example.test", address: "1 Road", accountRef: "BBB", notes: "two", targetAccount: true });
    ok(mf.data.address === "1 Road" && mf.data.billingEmail === undefined && mf.data.targetAccount === true && String(mf.data.notes).includes("From B: two"), "a merge fills blanks only, keeps both notes and target");
    ok(mf.clashes.some(c => c.field === "Sage code" && c.keep === "AAA"), "and lists clashes (the kept one wins)");
    ok(C.lookAlikePairs([{ id: 5, name: "Same Co" }, { id: 3, name: "Same Co Ltd" }], new Set(["3:5"])).length === 0, "a pair marked different stops showing");

    // ── Set up two look-alikes ──
    const tag = Date.now().toString(36).slice(-5);
    const keep = await db.client.create({ data: { name: `ZZ Example Merge ${tag} Ltd`, type: "other", billingEmail: "keep@example.test" } });
    const drop = await db.client.create({ data: { name: `ZZ Example Merge ${tag} Limited`, type: "other", address: "1 Example Road", companyNumber: "09999999", notes: "ZZ drop note" } });
    made.client.push(keep.id, drop.id);
    const opp = await db.opportunity.create({ data: { title: "ZZ Example deal", type: "other", clientId: drop.id } }); made.opp.push(opp.id);
    const q = await db.quote.create({ data: { number: `ZZM-${tag}`, title: "ZZ Example quote", clientId: drop.id } }); made.quote.push(q.id);
    const j = await db.job.create({ data: { number: `ZZMJ-${tag}`, title: "ZZ Example job", clientId: drop.id } }); made.job.push(j.id);
    const inv = await db.companyInvoice.create({ data: { type: "sales", kind: "invoice", party: drop.name, clientId: drop.id, description: "ZZ", status: "draft" } }); made.ci.push(inv.id);
    const p = await db.production.create({ data: { name: `ZZ Example Merge Show ${tag}`, type: "Other", bdClientId: drop.id } }); made.prod.push(p.id);
    await db.contact.create({ data: { clientId: drop.id, name: "ZZ Example Person" } });
    await db.clientNote.create({ data: { clientId: drop.id, text: "ZZ Example earlier note" } });

    // ── Duplicates list ──
    ok((await m("/api/clients/duplicates")).status === 403, "only admins see the duplicates list");
    let d = await json(await a("/api/clients/duplicates"));
    ok(d.pairs?.some(x => x.a.id === keep.id && x.b.id === drop.id), "the look-alike pair is listed");

    // ── Merge ──
    ok((await m("/api/clients/merge", { method: "POST", body: JSON.stringify({ keepId: keep.id, dropId: drop.id }) })).status === 403, "only admins can merge");
    ok((await a("/api/clients/merge", { method: "POST", body: JSON.stringify({ keepId: keep.id, dropId: keep.id }) })).status === 400, "a client can't be merged into itself");
    const pv = await json(await a("/api/clients/merge", { method: "POST", body: JSON.stringify({ keepId: keep.id, dropId: drop.id, preview: true }) }));
    const n = l => pv.moves?.find(x => x.label === l)?.n;
    ok(n("deals") === 1 && n("quotes") === 1 && n("jobs") === 1 && n("invoices") === 1 && n("productions") === 1 && n("contacts") === 1 && n("notes") === 1, "the preview counts what would move");
    ok(pv.filled?.includes("address") && pv.filled?.includes("company number"), "and what would be filled in");
    ok(!!(await db.client.findUnique({ where: { id: drop.id } })), "a preview changes nothing");
    const r = await a("/api/clients/merge", { method: "POST", body: JSON.stringify({ keepId: keep.id, dropId: drop.id }) });
    ok(r.status === 200, "the admin merges them");
    ok(!(await db.client.findUnique({ where: { id: drop.id } })), "the merged-in client is gone");
    const k = await db.client.findUnique({ where: { id: keep.id } });
    ok(k.address === "1 Example Road" && k.companyNumber === "09999999" && k.billingEmail === "keep@example.test" && k.notes.includes("ZZ drop note"), "the kept client has its blanks filled and its own details kept");
    const [o2, q2, j2, i2, p2, ct, notes] = await Promise.all([
      db.opportunity.findUnique({ where: { id: opp.id } }), db.quote.findUnique({ where: { id: q.id } }), db.job.findUnique({ where: { id: j.id } }),
      db.companyInvoice.findUnique({ where: { id: inv.id } }), db.production.findUnique({ where: { id: p.id } }),
      db.contact.count({ where: { clientId: keep.id } }), db.clientNote.findMany({ where: { clientId: keep.id } }),
    ]);
    ok(o2.clientId === keep.id && q2.clientId === keep.id && j2.clientId === keep.id && i2.clientId === keep.id && p2.bdClientId === keep.id && ct === 1, "its deals, quotes, jobs, invoices, shows and contacts moved across");
    ok(notes.some(x => x.text.startsWith("Merged in")) && notes.some(x => x.text === "ZZ Example earlier note"), "its notes moved, and a note records the merge");

    // ── Different companies ──
    const x1 = await db.client.create({ data: { name: `ZZ Example Twin ${tag}`, type: "other" } });
    const x2 = await db.client.create({ data: { name: `ZZ Example Twin ${tag} Ltd`, type: "other" } });
    made.client.push(x1.id, x2.id);
    ok((await a("/api/clients/duplicates", { method: "POST", body: JSON.stringify({ aId: x2.id, bId: x1.id }) })).status === 200, "a pair can be marked as different companies");
    d = await json(await a("/api/clients/duplicates"));
    ok(!d.pairs?.some(x => x.a.id === x1.id && x.b.id === x2.id), "and stops showing");

    // ── Companies House check mark ──
    ok((await m(`/api/clients/${x1.id}`, { method: "PUT", body: JSON.stringify({ chChecked: true }) })).status === 200 && !!(await db.client.findUnique({ where: { id: x1.id } })).chCheckedAt, "a client can be marked as checked on Companies House");
    const page = await (await a("/clients/tidy", { headers: { accept: "text/html" } })).text();
    ok(page.includes("Tidy clients") && page.includes("Duplicates"), "the Tidy clients page opens for admins");
  } catch (e) {
    results.push(`FAIL  client-tidy crashed: ${e.message || String(e).slice(0, 300)}`);
  } finally {
    await db.user.update({ where: { email: member.email }, data: { permissions: was } });
    const ids = made.client;
    await db.clientNotDuplicate.deleteMany({ where: { OR: [{ aId: { in: ids } }, { bId: { in: ids } }] } });
    await db.clientNote.deleteMany({ where: { clientId: { in: ids } } });
    await db.contact.deleteMany({ where: { clientId: { in: ids } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    await db.production.deleteMany({ where: { id: { in: made.prod } } });
    await db.quote.deleteMany({ where: { id: { in: made.quote } } });
    await db.job.deleteMany({ where: { id: { in: made.job } } });
    await db.opportunity.deleteMany({ where: { id: { in: made.opp } } });
    await db.client.deleteMany({ where: { id: { in: ids } } });
  }
});
