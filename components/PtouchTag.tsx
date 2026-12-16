// A Brother P-touch tape label for the Assets register (16 Dec 2026, Toby: P700 with 24mm and 18mm
// TZe tape). The tape runs sideways: its width is the label's height, and each label is cut to length.
// The P700 prints about 18mm of a 24mm tape and about 14mm of an 18mm one, so everything sits inside that.
const INK = "#000";

export const PTOUCH_TAPES = {
  "24": { tape: 24, print: 18, length: 90, qr: 17, logoH: 8.6, codeH: 3.6, nameH: 2.3, nameMax: 5 },
  "18": { tape: 18, print: 14, length: 80, qr: 13.5, logoH: 6.8, codeH: 2.9, nameH: 1.9, nameMax: 2.2 },
} as const;
export type PtouchTape = keyof typeof PTOUCH_TAPES;
export const isPtouchTape = (v: unknown): v is PtouchTape => v === "24" || v === "18";

/** How long a label needs to be, in mm: cut just after its longest line (16 Dec 2026, Toby: no long
 *  empty tail after the name). Text widths are estimated from the font size; its length setting is the most. */
export function ptouchLength(tape: PtouchTape, code: string, name: string, logoAspect = 2.4, bigLogo = false): number {
  const t = sizes(tape, bigLogo);
  const nameLines = tape === "24" && !bigLogo ? 2 : 1;
  const nameW = (name.length * 0.56 * t.nameH) / nameLines + t.nameH; // a little spare for where a line breaks
  const text = Math.max(t.logoH * logoAspect, code.length * 0.62 * t.codeH, nameW);
  return Math.round(Math.min(t.length, Math.max(t.qr + 18, 1.5 + t.qr + 1.8 + text + 2.5)));
}

/** A squarer logo (PSG's) goes a fifth taller, with the name kept to one line to make room (16 Dec 2026, Toby). */
function sizes(tape: PtouchTape, bigLogo: boolean) {
  const t = PTOUCH_TAPES[tape];
  return bigLogo ? { ...t, logoH: t.logoH * 1.2, codeH: t.codeH * 0.94, nameH: t.nameH * 0.94, nameMax: t.nameH * 1.15 } : t;
}

export function PtouchTag({ tape, qr, code, name, logo, logoAlt, length, page, bigLogo = false }: { tape: PtouchTape; qr: string | null; code: string; name: string; logo?: string; logoAlt?: string; length?: number; page?: string; bigLogo?: boolean }) {
  const t = sizes(tape, bigLogo);
  const len = length ?? ptouchLength(tape, code, name, undefined, bigLogo);
  const pad = (t.tape - t.print) / 2; // the unprinted edges of the tape
  return (
    <div className="pt-lbl" style={{ ...(page ? { page } : {}), width: `${len}mm`, height: `${t.tape}mm`, boxSizing: "border-box", padding: `${pad}mm 1.5mm`, display: "flex", gap: "1.8mm", alignItems: "center", background: "#fff", color: INK, fontFamily: "Arial, Helvetica, sans-serif", border: "0.3mm solid #ccc", overflow: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn on the server */}
      {qr && <img src={qr} alt={`QR code for ${code}`} style={{ width: `${t.qr}mm`, height: `${t.qr}mm`, flexShrink: 0 }} />}
      <div style={{ minWidth: 0, flex: 1, height: `${t.print}mm`, display: "flex", flexDirection: "column", justifyContent: "center", gap: tape === "24" ? "0.6mm" : "0.4mm" }}>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element -- the company logo
          <img src={logo} alt={logoAlt ?? ""} style={{ height: `${t.logoH}mm`, width: "auto", maxWidth: "40mm", objectFit: "contain", alignSelf: "flex-start" }} />
        )}
        <span style={{ fontSize: `${t.codeH}mm`, fontWeight: 800, lineHeight: 1, fontFamily: "ui-monospace, Menlo, monospace", whiteSpace: "nowrap" }}>{code}</span>
        <strong style={{ fontSize: `${t.nameH}mm`, lineHeight: 1.1, maxHeight: `${t.nameMax}mm`, overflow: "hidden", ...(tape === "18" || bigLogo ? { whiteSpace: "nowrap", textOverflow: "ellipsis" } : { overflowWrap: "anywhere" }) }}>{name}</strong>
      </div>
    </div>
  );
}

/** One label per page, each page as long as its own label (a named page each), tape width tall, no margins. */
export const ptouchPrintCss = (tape: PtouchTape, lengths: number[]) => {
  const t = PTOUCH_TAPES[tape];
  const pages = [...new Set(lengths)].map(l => `@page pt${l} { size: ${l}mm ${t.tape}mm; margin: 0; }`).join(" ");
  return `@media print { @page { size: ${t.length}mm ${t.tape}mm; margin: 0; } ${pages} body { background: #fff !important; } .kit-sheet { padding: 0 !important; gap: 0 !important; } .pt-lbl { border: 0 !important; break-after: page; } .pt-lbl:last-child { break-after: auto; } }`;
};
