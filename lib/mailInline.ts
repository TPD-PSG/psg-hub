// Logos inside the email (5 Dec 2026). Pictures linked from the web are often blocked until the
// reader clicks "Download pictures" (Outlook especially), so the PSG and TWS logos are attached to
// the email itself and the HTML points at the attachment (cid:). Any email using
// <origin>/email/psg-white.png or /email/tws-logo.png gets this automatically. Alias-free for tests.
import { readFileSync } from "node:fs";
import path from "node:path";

export const INLINE_IMAGES = [
  { file: "psg-white.png", cid: "psg-logo" },
  { file: "tws-logo.png", cid: "tws-logo" },
  { file: "psg-logo.png", cid: "psg-signature-logo" }, // the Finance signature on invoice emails (12 Dec 2026)
  // the new Finance signatures (18 Dec 2026, Toby's "PSG email signatures_5"): attached too, so Outlook shows them
  { file: "sig-psg-logo-navy.png", cid: "sig-psg-logo" },
  { file: "sig-tws-logo.png", cid: "sig-tws-logo" },
  { file: "sig-tws-logo-small.png", cid: "sig-tws-small" },
  { file: "sig-psg-apps-small.png", cid: "sig-psg-apps" },
] as const;

export type InlineAttachment = { name: string; contentType: string; base64: string; contentId: string };

const cache = new Map<string, string | null>();
function fileBase64(file: string, dir: string) {
  const key = path.join(dir, file);
  if (!cache.has(key)) {
    try { cache.set(key, readFileSync(key).toString("base64")); } catch { cache.set(key, null); }
  }
  return cache.get(key) ?? null;
}

/** Swap linked logos for attached ones. If a logo file can't be read, its link is left as it was. */
export function inlineImages(html: string, dir = path.join(process.cwd(), "public", "email")): { html: string; attachments: InlineAttachment[] } {
  const attachments: InlineAttachment[] = [];
  let out = html;
  for (const img of INLINE_IMAGES) {
    const re = new RegExp(`src="[^"]*/email/${img.file.replace(".", "\\.")}"`, "g");
    if (!re.test(out)) continue;
    const b64 = fileBase64(img.file, dir);
    if (!b64) continue;
    out = out.replace(re, `src="cid:${img.cid}"`);
    attachments.push({ name: img.file, contentType: "image/png", base64: b64, contentId: img.cid });
  }
  return { html: out, attachments };
}
