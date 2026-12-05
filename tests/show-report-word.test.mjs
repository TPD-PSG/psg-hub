import { run } from "./lib.mjs";
import JSZip from "jszip";

// Show reports sent as Word documents (5 Dec 2026: Sleeping Beauty at Harrow came as .docx and was
// skipped as "no PDF"). The import now takes .docx too and reads its text; nothing here calls Claude.
export default () => run("show-report-word", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { isDocx, isReportAttachment, reportBlock, DOCX_MIME } = await import("../lib/reportFiles.ts");

  // A tiny real .docx: the parts Word needs, with a table like a show report's timings
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  const p = t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p("Sleeping Beauty – Show Report 1")}<w:tbl><w:tr><w:tc>${p("Act 1 up")}</w:tc><w:tc>${p("14:30")}</w:tc></w:tr></w:tbl>${p("House: 412")}</w:body></w:document>`);
  const docx = await zip.generateAsync({ type: "nodebuffer" });

  ok(isDocx(docx) && !isDocx(Buffer.from("%PDF-1.7")), "a .docx is told apart from a PDF by its first bytes");
  ok(isReportAttachment({ contentType: DOCX_MIME, name: "Show report sleeping beauty.docx" }), "a Word attachment counts as a report");
  ok(isReportAttachment({ contentType: "application/octet-stream", name: "report.DOCX" }) && isReportAttachment({ contentType: "application/octet-stream", name: "r.pdf" }), "named .docx or .pdf counts even with a generic type");
  ok(!isReportAttachment({ contentType: "image/png", name: "logo.png" }) && !isReportAttachment({ contentType: "text/plain", name: "notes.txt" }), "pictures and other files don't");

  const block = await reportBlock(docx.toString("base64"));
  ok(block.type === "text" && block.text.includes("Sleeping Beauty") && block.text.includes("House: 412"), "a Word report is read as its text");
  ok(block.type === "text" && /<table>.*Act 1 up.*14:30/s.test(block.text), "its tables are kept, so timings stay with their labels");
  const pdf = await reportBlock(Buffer.from("%PDF-1.7 test").toString("base64"));
  ok(pdf.type === "document", "a PDF is still sent as a PDF");
});
