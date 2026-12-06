// Uploading show reports by hand takes Word documents as well as PDFs (6 Dec 2026). Only the checks
// before the AI reads it are tested here, so nothing is sent to Claude.
import { run, BASE } from "./lib.mjs";
import { isReportAttachment } from "../lib/reportFiles.ts";

export default () => run("report-upload-word", async ({ users, login, results }) => {
  const a = await login(users[3].email);
  const up = async (name, type, bytes) => {
    const fd = new FormData();
    fd.append("pdf", new Blob([bytes], { type }), name);
    const r = await fetch(BASE + "/api/productions/1/show-reports/upload-pdf", { method: "POST", body: fd, headers: { cookie: a.cookie } });
    return { status: r.status, error: (await r.json().catch(() => ({}))).error ?? "" };
  };
  const ok = (cond, what) => results.push(`${cond ? "PASS" : "FAIL"}  ${what}`);
  const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  let r = await up("Report 12.doc", "application/msword", "old word");
  ok(r.status === 400 && /old Word file/.test(r.error), `an old .doc is refused with "save it as .docx" (${r.status} ${r.error})`);
  r = await up("Report 12.docx", DOCX, "not really a zip");
  ok(r.status === 400 && /doesn't look like a Word document/.test(r.error), `a fake .docx is refused (${r.status} ${r.error})`);
  r = await up("notes.txt", "text/plain", "hello");
  ok(r.status === 400 && /PDF or a Word document/.test(r.error), `a text file is refused, saying PDF or Word (${r.status} ${r.error})`);

  ok(isReportAttachment({ name: "Report.docx", contentType: DOCX }), "a .docx counts as a report file");
  ok(!isReportAttachment({ name: "notes.txt", contentType: "text/plain" }), "a .txt doesn't");
});
