"use client";

// Avery L6011 heavy-duty silver labels (15 Dec 2026, TWS): 27 to an A4 sheet, 3 across and 9 down,
// each 63.5 × 29.6 mm, for asset tags and workshop stock. Laser printers only. The sheet's layout:
// 15.3 mm top and bottom, 7.25 mm each side, 2.5 mm between columns, no gap between rows.
// `skip` leaves that many labels blank at the start, so a part-used sheet can go through again.
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { L6011 } from "@/lib/averyL6011";

const INK = "#000C3B";
const noop = () => () => {};

export type SheetLabel = { key: string | number; qr: string | null; code: string; name: string; logo?: string | null; logoAlt?: string; line?: string | null };

/** One 63.5 × 29.6 mm label: QR on the left, logo, name and code on the right. */
function Label({ l }: { l: SheetLabel }) {
  return (
    <div className="l6011-lbl" style={{ width: `${L6011.w}mm`, height: `${L6011.h}mm`, boxSizing: "border-box", padding: "2mm 2.5mm", display: "flex", gap: "2mm", alignItems: "center", color: INK, fontFamily: "Arial, Helvetica, sans-serif", overflow: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn by the Hub */}
      {l.qr && <img src={l.qr} alt={`QR code for ${l.code}`} style={{ width: "25mm", height: "25mm", flexShrink: 0 }} />}
      <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: "0.6mm", alignSelf: "stretch", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the company logo */}
        {l.logo && <img src={l.logo} alt={l.logoAlt ?? ""} style={{ height: "6mm", width: "auto", maxWidth: "30mm", objectFit: "contain", alignSelf: "flex-start" }} />}
        {l.line && <span style={{ fontSize: "2mm", fontWeight: 700, letterSpacing: "0.15mm", textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.line}</span>}
        <strong style={{ fontSize: "2.8mm", lineHeight: 1.1, overflowWrap: "anywhere", maxHeight: "9.3mm", overflow: "hidden" }}>{l.name}</strong>
        <span style={{ fontSize: "3.2mm", fontWeight: 800, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap" }}>{l.code}</span>
      </div>
    </div>
  );
}

/** Whole A4 sheets of labels, printed with no margins and no scaling. */
export function L6011Sheets({ labels, skip = 0 }: { labels: SheetLabel[]; skip?: number }) {
  const cells: (SheetLabel | null)[] = [...Array(Math.max(0, Math.min(skip, L6011.perSheet - 1))).fill(null), ...labels];
  const sheets: (SheetLabel | null)[][] = [];
  for (let i = 0; i < cells.length; i += L6011.perSheet) sheets.push(cells.slice(i, i + L6011.perSheet));
  // Printed, the sheets must start at the very top-left of the page whatever the page around them has, so a
  // copy goes straight under <body> and is all that prints; the screen shows the one in place.
  const ready = useSyncExternalStore(noop, () => true, () => false); // true once in the browser
  const draw = (cls: string) => (
    <div className={cls} style={{ display: "flex", flexDirection: "column", gap: "8mm", overflowX: "auto" }}>
      {sheets.map((s, n) => (
        <div key={n} className="l6011-sheet" style={{ width: "210mm", height: "297mm", boxSizing: "border-box", padding: `${L6011.top}mm ${L6011.side}mm`, background: "#fff", display: "grid", gridTemplateColumns: `repeat(${L6011.cols}, ${L6011.w}mm)`, gridAutoRows: `${L6011.h}mm`, columnGap: `${L6011.gap}mm`, alignContent: "start", flexShrink: 0 }}>
          {s.map((l, i) => l ? <Label key={l.key} l={l} /> : <div key={`skip-${i}`} className="l6011-skip" />)}
        </div>
      ))}
    </div>
  );
  return <>{draw("l6011-wrap")}{ready && createPortal(draw("l6011-print"), document.body)}</>;
}
