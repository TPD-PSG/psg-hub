// The text of a PDF as lines, each a list of pieces with their x position and whether they're bold
// (Flex's Inventory Count PDF import, 11 Dec 2026). No database, so tests can use it on its own.
import { getDocumentProxy } from "unpdf";
import type { PdfLine } from "./flexPdfStockCore.ts";

/** The PDF's text as lines (top to bottom, page by page), each a list of pieces with their x position. */
export async function pdfLines(buf: Uint8Array): Promise<PdfLine[]> {
  const pdf = await getDocumentProxy(buf);
  const out: PdfLine[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    type Item = { str: string; transform: number[]; width: number; fontName: string };
    // Keep narrow spaces (a word gap inside a heading), drop wide ones (the gap between columns)
    const items = (tc.items as Item[]).filter(i => typeof i.str === "string" && (i.str.trim() || (i.str && i.width > 0 && i.width <= 8)));
    // Flex's bold font is the one its column headings use
    const boldFont = items.find(i => i.str.trim() === "ITEM")?.fontName;
    const rows = new Map<number, Item[]>();
    for (const i of items) {
      const y = Math.round(i.transform[5]);
      const near = [...rows.keys()].find(r => Math.abs(r - y) <= 2) ?? y;
      rows.set(near, [...(rows.get(near) ?? []), i]);
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      // Pieces that touch are one piece of text ("Replacement" + " " + "Cost")
      const line: PdfLine = [];
      for (const i of rows.get(y)!.sort((a, b) => a.transform[4] - b.transform[4])) {
        const x = i.transform[4], last = line[line.length - 1];
        if (last && x - (last.x + last.w) <= 1.5) { last.str += i.str; last.w = x + i.width - last.x; last.bold = last.bold || (!!boldFont && i.fontName === boldFont && !!i.str.trim()); }
        else line.push({ x, w: i.width, str: i.str, bold: !!boldFont && i.fontName === boldFont });
      }
      out.push(line.map(p => ({ ...p, str: p.str.replace(/\s+/g, " ").trim() })).filter(p => p.str));
    }
  }
  return out;
}

