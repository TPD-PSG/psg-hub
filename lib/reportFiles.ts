// Show-report attachments: PDFs, and Word documents read as their text. No Hub imports, so tests can load it.

/** Is this file a Word document (.docx is a zip, so it starts "PK")? Anything else is read as a PDF. */
export const isDocx = (b: Buffer) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Show reports are emailed as PDFs, sometimes as Word documents (Dec 2026: Sleeping Beauty, Harrow). */
export const isReportAttachment = (a: { contentType?: string; name?: string }) => {
  const name = (a.name ?? "").toLowerCase();
  return a.contentType === "application/pdf" || a.contentType === DOCX_MIME || name.endsWith(".pdf") || (name.endsWith(".docx") && a.contentType !== "text/html");
};

/** The report as Claude reads it: a PDF as itself, a Word document as its text (tables kept as HTML). */
export async function reportBlock(base64: string) {
  const buf = Buffer.from(base64, "base64");
  if (!isDocx(buf)) return { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: base64.replace(/\s/g, "") } };
  type Mammoth = { convertToHtml: (input: { buffer: Buffer }, opts: object) => Promise<{ value: string }>; images: { imgElement: (f: () => Promise<{ src: string }>) => unknown } };
  const mod = await import("mammoth") as unknown as Mammoth & { default?: Mammoth };
  const mammoth = mod.default ?? mod;
  const { value } = await mammoth.convertToHtml({ buffer: buf }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
  return { type: "text" as const, text: `The show report is a Word document. Its contents, as HTML:\n\n${value.slice(0, 150_000)}` };
}
