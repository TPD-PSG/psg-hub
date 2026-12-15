// Avery L6011 silver labels (15 Dec 2026, TWS): the sheet's measurements and print rules, shared by the
// server label pages and the sheet component (components/AveryL6011.tsx).
export const L6011 = { perSheet: 27, cols: 3, w: 63.5, h: 29.6, top: 15.3, side: 7.25, gap: 2.5 } as const;

/** On screen each label shows its edge; printed, the sheet fills the A4 page exactly. */
export const L6011_CSS = `.l6011-lbl, .l6011-skip { outline: 0.2mm dashed #c6cbd8; } .l6011-print { display: none !important; }
@media print { @page { size: A4; margin: 0; } html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  body > *:not(.l6011-print) { display: none !important; } .l6011-print { display: block !important; position: static !important; overflow: visible !important; }
  .l6011-sheet { break-after: page; } .l6011-sheet:last-child { break-after: auto; } .l6011-lbl, .l6011-skip { outline: 0 !important; } }`;

/** How many labels on the first sheet are already used (from ?skip=). */
export const skipFrom = (v?: string) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < L6011.perSheet ? n : 0; };
