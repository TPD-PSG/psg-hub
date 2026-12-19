import { run } from "./lib.mjs";

// Copies of what the Hub sent out (19 Dec 2026, Toby: "we should probably keep copies of everything we send out").
// Finance staff see what Finance sends (invoices, statements, reminders, remittances, quotes); only admins see
// the rest (call sheets, recruitment, ...); a record's copies are found by its ref; files come back exactly.
export default () => run("sent-documents", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, viewer, member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), v = await login(viewer.email);
  const json = r => r.json().catch(() => ({}));
  const pdf = Buffer.from("%PDF-1.4 zz sent copy");
  const inv = await db.sentDocument.create({ data: { kind: "invoice", refs: ",invoice:990001,", subject: "ZZ Invoice 990001", html: "<p>ZZ please find</p>", sentTo: "zz-client@example.test", byId: admin.id, attachments: { create: [{ name: "ZZ-990001.pdf", mime: "application/pdf", size: pdf.length, fileData: pdf.toString("base64") }] } }, include: { attachments: true } });
  const cs = await db.sentDocument.create({ data: { kind: "call-sheet", subject: "ZZ call sheet", html: "<p>x</p>", sentTo: "zz-crew@example.test" } });
  try {
    const all = await json(await a("/api/sent-documents?q=ZZ"));
    ok(all.docs?.some(d => d.id === inv.id) && all.docs.some(d => d.id === cs.id), "an admin sees everything sent");
    const mine = await m("/api/sent-documents?q=ZZ");
    const mj = await json(mine);
    if (mine.status === 200) ok(mj.docs.some(d => d.id === inv.id) && !mj.docs.some(d => d.id === cs.id), "Finance staff see Finance's, not call sheets");
    else ok(mine.status === 403, "staff without Finance can't see the list");
    ok((await v("/api/sent-documents")).status === 403 || (await v("/api/sent-documents")).status === 401, "people who aren't PSG staff can't");
    const byRef = await json(await a("/api/sent-documents?ref=invoice:990001"));
    ok(byRef.docs?.length === 1 && byRef.docs[0].id === inv.id && byRef.docs[0].by === ((await db.user.findUnique({ where: { id: admin.id }, select: { name: true } }))?.name ?? null), "an invoice's copies are found by the invoice");
    ok((await json(await a("/api/sent-documents?ref=invoice:99000"))).docs?.length === 0, "and only that invoice's");
    const one = await json(await a(`/api/sent-documents/${inv.id}`));
    ok(one.html === "<p>ZZ please find</p>" && one.sentTo === "zz-client@example.test" && one.attachments?.[0]?.name === "ZZ-990001.pdf", "opening one shows the email as it went");
    const f = await a(`/api/sent-documents/${inv.id}?file=${inv.attachments[0].id}`);
    ok(f.status === 200 && f.headers.get("content-type") === "application/pdf" && Buffer.from(await f.arrayBuffer()).equals(pdf), "and the file exactly as attached");
    ok((await a(`/api/sent-documents/${cs.id}?file=${inv.attachments[0].id}`)).status === 404, "a file only opens from its own email");
    if (mine.status === 200) ok((await m(`/api/sent-documents/${cs.id}`)).status === 404, "Finance staff can't open a call sheet's copy");
    ok((await m("/api/sent-documents/test", { method: "POST" })).status === 403, "only an admin can email themself a test");
  } finally {
    await db.sentDocument.deleteMany({ where: { id: { in: [inv.id, cs.id] } } });
  }
});
