// Group H&S exports (11 Dec 2026): a show's own logo in the header band, just left of PSG's, on the H&S
// PDFs made from a production (show risk assessments, method statements, CPPs and the whole pack).
// Browser only (fetchLogoAsset).
import type { jsPDF } from "jspdf";
import { drawPsgLogo, fetchLogoAsset, type LogoAsset } from "@/lib/exports";

/** The show's logo, or null when there isn't one (or it won't load as a picture). */
export async function showLogoAsset(url: string | null | undefined): Promise<LogoAsset> {
  if (!url) return null;
  const a = await fetchLogoAsset(url);
  return a && a.w > 1 && a.h > 1 ? a : null;
}

/** Draw the PSG logo at the right of the band and the show's logo to its left, both the same height. */
export function drawBandLogos(doc: jsPDF, psg: LogoAsset, show: LogoAsset, right: number, top: number, h: number, maxW: number) {
  let x = right;
  for (const logo of [psg, show]) {
    if (!logo) continue;
    const w = Math.min(maxW, (logo.w / logo.h) * h), lh = w / (logo.w / logo.h);
    try { drawPsgLogo(doc, logo, x - w, top + (h - lh) / 2, w, lh); } catch { continue; }
    x -= w + 5;
  }
}
