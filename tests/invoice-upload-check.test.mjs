import { run, BASE } from "./lib.mjs";

// Emailed in: Check now and Upload invoice (10 Dec 2026). Only the refusals are tested here: a real
// upload is read by the AI (paid) and Check now reads the real mailboxes, so neither runs in tests.
export default () => run("invoice-upload-check", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3], member = users[2];
  const json = r => r.json().catch(() => ({}));
  const before = await db.emailedInvoice.count();
  const send = (who, fd) => fetch(`${BASE}/api/emailed-invoices/upload`, { method: "POST", body: fd, headers: { cookie: who.cookie } });
  const form = (box, files) => { const fd = new FormData(); if (box) fd.append("mailbox", box); for (const [body, type, name] of files) fd.append("file", new Blob([body], { type }), name); return fd; };

  const m = await login(member.email);
  let r = await m("/api/invoice-import", { method: "POST" });
  ok(r.status === 403, "Check now: staff without Finance can't");
  r = await send(m, form("finance", [["%PDF-1.4", "application/pdf", "a.pdf"]]));
  ok(r.status === 403, "Upload: staff without Finance can't");

  const a = await login(admin.email);
  r = await send(a, form("finance", [["hello", "text/plain", "notes.txt"]]));
  ok(r.status === 400 && (await json(r)).error.includes("notes.txt"), "Upload: a text file is refused, by name");
  r = await send(a, form(null, [["%PDF-1.4", "application/pdf", "a.pdf"]]));
  ok(r.status === 400 && (await json(r)).error.includes("which list"), "Upload: it needs a list to go on");
  r = await send(a, form("finance", []));
  ok(r.status === 400, "Upload: no file, no upload");
  r = await send(a, form("finance", Array.from({ length: 11 }, (_, i) => ["%PDF-1.4", "application/pdf", `${i}.pdf`])));
  ok(r.status === 400 && (await json(r)).error.includes("10"), "Upload: at most 10 at a time");
  ok((await db.emailedInvoice.count()) === before, "nothing was added by any of those");

  r = await a("/api/emailed-invoices?status=waiting");
  ok(r.status === 200 && "lastCheck" in (await json(r)), "the list says when the mailboxes were last checked");
});
