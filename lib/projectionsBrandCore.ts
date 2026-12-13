// Finance › Projections (14 Dec 2026, Toby: "these reports should be branded"): the look of the projection
// PDFs — PSG's navy and blue with its logo, or a company space's own colours and logo. Pure: the size of a
// PNG or JPEG logo from its bytes, and the colours from a space's tokens.

export type Rgb = [number, number, number];
export type PdfLogo = { dataUrl: string; w: number; h: number };
export type PdfBrand = { name: string; band: Rgb; bandInk: Rgb; rule: Rgb; tint: Rgb; ink: Rgb; logo: PdfLogo | null };

export const rgbOf = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** PSG's letterhead colours (as on its sales quotes): navy band, PSG blue rule, pale blue tint. */
export const PSG_BRAND: Omit<PdfBrand, "logo"> = { name: "Production Solutions Group", band: [0, 12, 59], bandInk: [255, 255, 255], rule: [61, 68, 212], tint: [233, 236, 247], ink: [13, 18, 102] };

/** A company with no logo or colour set (14 Dec 2026, Toby): a plain grey band with its own name, so its
 *  report never looks like PSG's by mistake. */
export const plainBrand = (name: string): Omit<PdfBrand, "logo"> => ({ name, band: [55, 60, 68], bandInk: [255, 255, 255], rule: [140, 146, 156], tint: [238, 240, 243], ink: [40, 44, 52] });

/** Whose look a company's reports have (14 Dec 2026, Toby): PSG's for PSG itself, for the companies that
 *  bank through it and for its Rentals & Crew and Apps spaces ("all their finances are through there");
 *  otherwise the company's own (or plain when it has no colour and no logo). */
export function brandKind(e: { id: number; bankWithId: number | null; spaceKind: string | null; hasSpace: boolean }, psgId: number | null, own: { color: string | null; logo: boolean }): "psg" | "own" | "plain" {
  if (psgId != null && (e.id === psgId || e.bankWithId === psgId)) return "psg";
  if (e.hasSpace && (e.spaceKind === "rentals" || e.spaceKind === "apps")) return "psg";
  return own.color || own.logo ? "own" : "plain";
}

/** A company space's look from its tokens (lib/spaceTheme.ts): the night bar, its accent, tint and accent ink. */
export function spaceBrand(name: string, t: Record<string, string>): Omit<PdfBrand, "logo"> {
  return { name, band: rgbOf(t["--tws-night"]), bandInk: [255, 255, 255], rule: rgbOf(t["--tws-accent"]), tint: rgbOf(t["--tws-tint"]), ink: rgbOf(t["--tws-accent-ink"]) };
}

/** Width and height of a PNG or JPEG from its bytes; null for anything else (SVG, WebP: no logo then). */
export function imageSize(b: Uint8Array): { w: number; h: number; kind: "PNG" | "JPEG" } | null {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { w: dv.getUint32(16), h: dv.getUint32(20), kind: "PNG" };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], kind: "JPEG" };
      i += 2 + len;
    }
  }
  return null;
}
