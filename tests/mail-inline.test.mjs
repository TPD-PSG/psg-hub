import { run } from "./lib.mjs";

// Logos attached inside emails (5 Dec 2026), so they show without "Download pictures". Nothing is sent.
export default () => run("mail-inline", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { inlineImages } = await import("../lib/mailInline.ts");
  const { pollEmailHtml } = await import("../lib/meetingPollsCore.ts");
  const html = pollEmailHtml({ origin: "https://hub.example.test", firstName: "Dana", label: "Meeting confirmed", line: "x", title: "T", rows: [], footer: "f" });
  const r = inlineImages(html);
  ok(r.html.includes('src="cid:psg-logo"') && !r.html.includes("/email/psg-white.png"), "the PSG logo points at the attachment, not the web");
  ok(r.attachments.length === 1 && r.attachments[0].contentId === "psg-logo" && r.attachments[0].contentType === "image/png" && Buffer.from(r.attachments[0].base64, "base64").subarray(1, 4).toString() === "PNG", "…and the real logo file is attached");
  const both = inlineImages('<img src="https://a.test/email/psg-white.png"><img src="https://a.test/email/tws-logo.png"><img src="https://a.test/email/psg-white.png">');
  ok(both.attachments.length === 2 && (both.html.match(/cid:psg-logo/g) ?? []).length === 2 && both.html.includes("cid:tws-logo"), "each logo is attached once, however often it's used");
  const plain = inlineImages("<p>No pictures</p>");
  ok(plain.attachments.length === 0 && plain.html === "<p>No pictures</p>", "an email without logos is left alone");
  const missing = inlineImages('<img src="https://a.test/email/psg-white.png">', "/nowhere");
  ok(missing.attachments.length === 0 && missing.html.includes("/email/psg-white.png"), "if the file can't be read, the web link stays");
});
