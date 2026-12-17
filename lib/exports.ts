import jsPDF from "jspdf";
import rawAutoTable from "jspdf-autotable";
import ExcelJS from "exceljs";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { londonToday } from "./today";
import { SESSIONS, SESSION_LABEL, rowHeading, type BreakdownRow } from "@/lib/scheduleBreakdown";

// jspdf-autotable records where the last table ended on the doc, but its types don't declare it
type WithAutoTable = jsPDF & { lastAutoTable: { finalY: number } };

export async function saveXlsx(wb: ExcelJS.Workbook, filename: string) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Header row in navy, Arial throughout, columns sized to their contents, header frozen with
// filters, and money columns (by header name) in £.
const MONEY_HEADER = /cost|rate|fee|amount|price|spent|budget|£/i;
function addSheet(wb: ExcelJS.Workbook, name: string, rows: (string | number | boolean | null | undefined)[][]) {
  const ws = wb.addWorksheet(name);
  for (const row of rows) ws.addRow(row);
  if (rows.length === 0) return;
  const header = rows[0];
  ws.eachRow(row => row.eachCell(c => { c.font = { name: "Arial", size: 10 }; c.alignment = { vertical: "top" }; }));
  ws.getRow(1).eachCell(c => {
    c.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1941" } };
  });
  header.forEach((h, i) => {
    const col = ws.getColumn(i + 1);
    const longest = Math.max(...rows.map(r => String(r[i] ?? "").split("\n").reduce((m, l) => Math.max(m, l.length), 0)));
    col.width = Math.min(50, Math.max(10, longest + 2));
    if (MONEY_HEADER.test(String(h ?? ""))) col.eachCell((c, rowNo) => { if (rowNo > 1 && typeof c.value === "number") c.numFmt = '£#,##0.00;[Red]-£#,##0.00'; });
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  if (rows.length > 1) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length, column: header.length } };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// jsPDF's built-in fonts only cover the Windows-1252 character set; anything else (arrows,
// ticks, minus signs, emoji) comes out as spaced-out garbage. So all PDF text passes through
// pdfText: common symbols get plain stand-ins, accents are dropped where needed (ł → l),
// emoji vanish, and anything else unprintable becomes "?".
const CP1252_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const PDF_SWAPS: Record<string, string> = {
  "→": "->", "←": "<-", "↔": "<->", "✓": "Yes", "✔": "Yes", "✗": "No", "✘": "No",
  "−": "-", "Ł": "L", "ł": "l", "Đ": "D", "đ": "d", "≤": "<=", "≥": ">=", "≠": "!=", "‑": "-", "′": "'", "″": "\"", // feet and inches (venue sizes)
};
const printable = (ch: string) => ch <= "\xff" || CP1252_EXTRA.includes(ch);
export function pdfText(s: string): string {
  return s.normalize("NFC").replace(/[^\x00-\xff]/gu, ch => {
    if (PDF_SWAPS[ch] != null) return PDF_SWAPS[ch];
    if (CP1252_EXTRA.includes(ch)) return ch;
    if (/\p{Extended_Pictographic}|[\u200d\ufe0f]/u.test(ch)) return ""; // emoji just drop out
    const bare = ch.normalize("NFD").replace(/\p{M}/gu, ""); // ź → z, ă → a
    return bare && [...bare].every(printable) ? bare : "?";
  });
}
/** Makes doc.text and doc.splitTextToSize clean their text first. */
export function pdfSafe(doc: jsPDF): jsPDF {
  const text = doc.text.bind(doc);
  const split = doc.splitTextToSize.bind(doc);
  const clean = (t: unknown): unknown => (Array.isArray(t) ? t.map(clean) : typeof t === "string" ? pdfText(t) : t);
  doc.text = ((t: unknown, ...rest: unknown[]) => (text as (...a: unknown[]) => jsPDF)(clean(t), ...rest)) as typeof doc.text;
  doc.splitTextToSize = ((t: unknown, ...rest: unknown[]) => (split as (...a: unknown[]) => string[])(clean(t), ...rest)) as typeof doc.splitTextToSize;
  return doc;
}
/** autoTable, with every cell's text cleaned for the PDF font. */
export const autoTable: typeof rawAutoTable = (doc, options) =>
  rawAutoTable(doc, {
    ...options,
    didParseCell: data => {
      data.cell.text = data.cell.text.map(t => (typeof t === "string" ? pdfText(t) : t));
      options.didParseCell?.(data);
    },
  });

function fmtGBP(n: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n);
}

export type LogoAsset = { dataUrl: string; w: number; h: number } | null;

const LOGO_MAX_PX = 600;

export async function fetchLogoAsset(url?: string): Promise<LogoAsset> {
  try {
    const res = await fetch(url ?? "/psg-logo.png");
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new window.Image();
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = dataUrl;
    });
    if (!img) return { dataUrl, w: 1, h: 1 };
    const w = img.naturalWidth, h = img.naturalHeight;
    // Logos print at most ~40mm wide. PDFs store images uncompressed, so a full-size logo
    // (the PSG one is 2500px) made every export ~16 MB; 600px is plenty for print.
    const scale = Math.min(1, LOGO_MAX_PX / Math.max(w, h));
    if (scale === 1) return { dataUrl, w, h };
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL("image/png"), w: canvas.width, h: canvas.height };
  } catch {
    return null;
  }
}

// The PSG logo is dark on a see-through background, so it sits on a white panel (as in the app)
// rather than vanishing into the navy header bar.
export function drawPsgLogo(doc: jsPDF, logo: NonNullable<LogoAsset>, x: number, y: number, w: number, h: number) {
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x - 1, y - 1, w + 2, h + 2, 1, 1, "F");
  doc.addImage(logo.dataUrl, /^data:image\/jpe?g/i.test(logo.dataUrl) ? "JPEG" : "PNG", x, y, w, h, undefined, "FAST");
}

export function basePDF(title: string, subtitle?: string, logo?: LogoAsset, prodLogo?: LogoAsset): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  drawHeaderBar(doc, title, logo, prodLogo);
  if (subtitle) {
    doc.setTextColor(60, 60, 60);
    doc.setFontSize(9);
    doc.text(subtitle, 10, 27);
  }
  doc.setTextColor(0, 0, 0);
  return doc;
}

/** The navy bar across the top of a landscape page: PSG logo and name, the production's logo, the title. */
export function drawHeaderBar(doc: jsPDF, title: string, logo?: LogoAsset, prodLogo?: LogoAsset) {
  doc.setFillColor(10, 25, 65);
  doc.rect(0, 0, 297, 20, "F");

  let textX = 10;
  if (logo) {
    const maxH = 16;
    const maxW = 40;
    const aspect = logo.w / logo.h;
    let lh = maxH;
    let lw = lh * aspect;
    if (lw > maxW) { lw = maxW; lh = lw / aspect; }
    const ly = 2 + (maxH - lh) / 2;
    drawPsgLogo(doc, logo, 4, ly, lw, lh);
    textX = 4 + lw + 4;
  }

  // Production logo — right side of header, before the title text
  let titleX = 297 - 10;
  if (prodLogo) {
    const maxH = 14;
    const maxW = 30;
    const aspect = prodLogo.w / prodLogo.h;
    let lh = maxH;
    let lw = lh * aspect;
    if (lw > maxW) { lw = maxW; lh = lw / aspect; }
    const lx = 297 - 10 - lw;
    const ly = 3 + (maxH - lh) / 2;
    doc.addImage(prodLogo.dataUrl, "PNG", lx, ly, lw, lh, undefined, "FAST");
    titleX = lx - 3;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text("Production Solutions Group", textX, 13);
  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text(title, titleX, 13, { align: "right" });
  doc.setTextColor(0, 0, 0);
}

export function addFooters(doc: jsPDF, landscape = true) {
  const pageW = landscape ? 297 : 210;
  const pageH = landscape ? 210 : 297;
  const pageCount = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(160, 160, 180);
    doc.text(`Page ${i} of ${pageCount}`, pageW - 10, pageH - 7, { align: "right" });
    doc.text(`Exported ${fmtDate(new Date().toISOString())}`, 10, pageH - 7);
  }
}

// The budget exports live in lib/budgetExport.ts.

// ── Schedule ─────────────────────────────────────────────────────────────────

type ScheduleEvent = { title: string; type: string; startAt: string; endAt: string; location: string | null; notes: string | null };

export async function exportSchedulePDF(productionName: string, events: ScheduleEvent[], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`Schedule — ${productionName}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);
  autoTable(doc, {
    startY: 32,
    head: [["Date", "Start", "End", "Title", "Type", "Location", "Notes"]],
    body: events.map((e) => [
      fmtDate(e.startAt),
      new Date(e.startAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      new Date(e.endAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      e.title, e.type, e.location ?? "", e.notes ?? "",
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [10, 25, 65] },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(`schedule-${productionName.replace(/\s+/g, "-").toLowerCase()}.pdf`);
}

export async function exportScheduleXLSX(productionName: string, events: ScheduleEvent[]) {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Schedule", [
    ["Date", "Start", "End", "Title", "Type", "Location", "Notes"],
    ...events.map((e) => [
      fmtDate(e.startAt),
      new Date(e.startAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      new Date(e.endAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      e.title, e.type, e.location ?? "", e.notes ?? "",
    ]),
  ]);
  await saveXlsx(wb, `schedule-${productionName.replace(/\s+/g, "-").toLowerCase()}.xlsx`);
}

// ── Schedule breakdown (17 Dec 2026) ───────────────────────────────────────
// Days down the side, Morning / Afternoon / Evening (/ Overnight) across, centred like the Excel ones PMs keep

type BreakdownForExport = { name: string; overnight: boolean; rows: BreakdownRow[] };
const breakdownFile = (productionName: string, b: BreakdownForExport) => `${productionName} ${b.name}`.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

/** print (17 Dec 2026, "add a print button"): a tab opened in the click (so it isn't blocked) shows the PDF and opens the print dialog */
export async function exportBreakdownPDF(productionName: string, b: BreakdownForExport, productionLogoUrl?: string | null, print?: Window | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`${b.name} — ${productionName}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);
  const cols = b.overnight ? SESSIONS : SESSIONS.filter(x => x !== "overnight");
  autoTable(doc, {
    startY: 32,
    head: [["", ...cols.map(c => SESSION_LABEL[c].toUpperCase())]],
    body: b.rows.map(r => {
      if (r.spacer) return [{ content: "", colSpan: cols.length + 1, styles: { minCellHeight: 3, cellPadding: 0 } }];
      const head = { content: rowHeading(r), styles: { fontStyle: "normal" as const } };
      if (r.allDay) return [head, { content: r.allDay, colSpan: 3, styles: { fontStyle: "italic" as const } }, ...(b.overnight ? [r.overnight ?? ""] : [])];
      return [head, ...cols.map(c => r[c] ?? "")];
    }),
    styles: { fontSize: 8, cellPadding: 2, halign: "center", valign: "middle", lineColor: [200, 200, 200], lineWidth: 0.1 },
    headStyles: { fillColor: [10, 25, 65], halign: "center" },
    columnStyles: { 0: { cellWidth: 48 } },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  if (print) {
    doc.autoPrint();
    print.location.href = String(doc.output("bloburl"));
    return;
  }
  doc.save(`${breakdownFile(productionName, b)}.pdf`);
}

export async function exportBreakdownXLSX(productionName: string, b: BreakdownForExport) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet((b.name || "Breakdown").replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  const cols = b.overnight ? SESSIONS : SESSIONS.filter(x => x !== "overnight");
  ws.columns = [{ width: 30 }, ...cols.map(() => ({ width: 36 }))];
  const head = ws.addRow(["", ...cols.map(c => SESSION_LABEL[c].toUpperCase())]);
  head.font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" } };
  head.eachCell(c => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1941" } }; });
  for (const r of b.rows) {
    if (r.spacer) { ws.addRow([]).height = 8; continue; }
    const values = r.allDay ? [rowHeading(r), r.allDay, "", "", ...(b.overnight ? [r.overnight ?? ""] : [])] : [rowHeading(r), ...cols.map(c => r[c] ?? "")];
    const row = ws.addRow(values);
    if (r.allDay) { ws.mergeCells(row.number, 2, row.number, 4); row.getCell(2).font = { name: "Arial", italic: true }; }
    const lines = Math.max(1, ...values.map(v => String(v).split("\n").length));
    row.height = Math.max(20, lines * 14 + 6);
  }
  ws.eachRow(row => row.eachCell({ includeEmpty: true }, c => {
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    if (!c.font?.bold && !c.font?.italic) c.font = { name: "Arial", size: 10 };
    c.border = { top: { style: "thin", color: { argb: "FFD0D0D0" } }, bottom: { style: "thin", color: { argb: "FFD0D0D0" } }, left: { style: "thin", color: { argb: "FFD0D0D0" } }, right: { style: "thin", color: { argb: "FFD0D0D0" } } };
  }));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  await saveXlsx(wb, `${breakdownFile(productionName, b)}.xlsx`);
}

// ── Crew ─────────────────────────────────────────────────────────────────────

// Freelancer or crew (replacing TeamTrack, stage 0); older rows fall back to the Freelance tick
const crewType = (c: { isFreelance: boolean; workerType?: string }) => c.workerType === "crew" ? "Crew" : c.workerType === "freelancer" ? "Freelancer" : c.isFreelance ? "Freelancer" : "Crew";
type CrewRow = { name: string; discipline: string; phone: string | null; email: string | null; company: string | null; isFreelance: boolean; workerType?: string; insuranceProvider: string | null; insurancePolicyNo: string | null; insuranceExpiry: string | null; insuranceCoverType: string | null };

export async function exportCrewPDF(title: string, crew: CrewRow[], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`Crew — ${title}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);
  autoTable(doc, {
    startY: 32,
    head: [["Name", "Discipline", "Type", "Phone", "Email", "Company", "Ins. Provider", "Policy No.", "Expiry", "Cover Type"]],
    body: crew.map((c) => [
      c.name, c.discipline, crewType(c),
      c.phone ?? "", c.email ?? "", c.company ?? "",
      c.insuranceProvider ?? "", c.insurancePolicyNo ?? "",
      c.insuranceExpiry ? fmtDate(c.insuranceExpiry) : "",
      c.insuranceCoverType ?? "",
    ]),
    styles: { fontSize: 7, cellPadding: 2 },
    headStyles: { fillColor: [10, 25, 65] },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(`crew-${title.replace(/\s+/g, "-").toLowerCase()}.pdf`);
}

export async function exportCrewXLSX(title: string, crew: CrewRow[]) {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Crew", [
    ["Name", "Discipline", "Type", "Phone", "Email", "Company", "Insurance Provider", "Policy No.", "Insurance Expiry", "Cover Type"],
    ...crew.map((c) => [
      c.name, c.discipline, crewType(c),
      c.phone ?? "", c.email ?? "", c.company ?? "",
      c.insuranceProvider ?? "", c.insurancePolicyNo ?? "",
      c.insuranceExpiry ? fmtDate(c.insuranceExpiry) : "",
      c.insuranceCoverType ?? "",
    ]),
  ]);
  await saveXlsx(wb, `crew-${title.replace(/\s+/g, "-").toLowerCase()}.xlsx`);
}

// ── Accommodation ────────────────────────────────────────────────────────────

type BookingRow = { hotel: { name: string; city: string | null }; crew: { name: string; discipline: string } | null; guestName: string | null; roomType: string | null; roomNumber: string | null; checkIn: string; checkOut: string; ratePerNight: number | null; totalCost: number | null; confirmationNo: string | null; isPaid: boolean; notes: string | null };

export async function exportAccommodationPDF(productionName: string, bookings: BookingRow[], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`Accommodation — ${productionName}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);
  autoTable(doc, {
    startY: 32,
    head: [["Guest", "Hotel", "Room Type", "Room No.", "Check In", "Check Out", "Nights", "Total", "Ref", "Paid"]],
    body: bookings.map((b) => {
      const nights = Math.round((new Date(b.checkOut).getTime() - new Date(b.checkIn).getTime()) / 86400000);
      const cost = b.totalCost ?? (b.ratePerNight ? b.ratePerNight * nights : null);
      return [
        b.crew ? b.crew.name : (b.guestName || "Unassigned"),
        `${b.hotel.name}${b.hotel.city ? ` (${b.hotel.city})` : ""}`,
        b.roomType ?? "", b.roomNumber ?? "",
        fmtDate(b.checkIn), fmtDate(b.checkOut), String(nights),
        cost ? fmtGBP(cost) : "", b.confirmationNo ?? "",
        b.isPaid ? "Yes" : "No",
      ];
    }),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [10, 25, 65] },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(`accommodation-${productionName.replace(/\s+/g, "-").toLowerCase()}.pdf`);
}

export async function exportAccommodationXLSX(productionName: string, bookings: BookingRow[]) {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Accommodation", [
    ["Guest", "Hotel", "City", "Room Type", "Room No.", "Check In", "Check Out", "Nights", "Rate/Night", "Total Cost", "Confirmation Ref", "Paid", "Notes"],
    ...bookings.map((b) => {
      const nights = Math.round((new Date(b.checkOut).getTime() - new Date(b.checkIn).getTime()) / 86400000);
      return [
        b.crew ? b.crew.name : (b.guestName || "Unassigned"),
        b.hotel.name, b.hotel.city ?? "",
        b.roomType ?? "", b.roomNumber ?? "",
        fmtDate(b.checkIn), fmtDate(b.checkOut), nights,
        b.ratePerNight ?? "", b.totalCost ?? (b.ratePerNight ? b.ratePerNight * nights : ""),
        b.confirmationNo ?? "", b.isPaid ? "Yes" : "No", b.notes ?? "",
      ];
    }),
  ]);
  await saveXlsx(wb, `accommodation-${productionName.replace(/\s+/g, "-").toLowerCase()}.xlsx`);
}

// ── Haulage ──────────────────────────────────────────────────────────────────

type MovementRow = { haulageCompany: string; fromLocation: string; toLocation: string; departureAt: string; arrivalAt: string | null; driverName: string | null; vehicleInfo: string | null; cargo: string | null; notes: string | null; production?: { name: string } };

export async function exportHaulagePDF(title: string, movements: MovementRow[], includeProduction = false, productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`Haulage — ${title}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);
  const head = includeProduction
    ? [["Production", "Company", "From", "To", "Departure", "Arrival", "Driver", "Vehicle", "Cargo"]]
    : [["Company", "From", "To", "Departure", "Arrival", "Driver", "Vehicle", "Cargo"]];
  const body = movements.map((m) => {
    const row = [m.haulageCompany, m.fromLocation, m.toLocation, fmtDateTime(m.departureAt), m.arrivalAt ? fmtDateTime(m.arrivalAt) : "", m.driverName ?? "", m.vehicleInfo ?? "", m.cargo ?? ""];
    return includeProduction ? [m.production?.name ?? "", ...row] : row;
  });
  autoTable(doc, {
    startY: 32,
    head,
    body,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [10, 25, 65] },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(`haulage-${title.replace(/\s+/g, "-").toLowerCase()}.pdf`);
}

export async function exportHaulageXLSX(title: string, movements: MovementRow[], includeProduction = false) {
  const headers = includeProduction
    ? ["Production", "Company", "From", "To", "Departure", "Arrival", "Driver", "Vehicle", "Cargo", "Notes"]
    : ["Company", "From", "To", "Departure", "Arrival", "Driver", "Vehicle", "Cargo", "Notes"];
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Haulage", [
    headers,
    ...movements.map((m) => {
      const row = [m.haulageCompany, m.fromLocation, m.toLocation, fmtDateTime(m.departureAt), m.arrivalAt ? fmtDateTime(m.arrivalAt) : "", m.driverName ?? "", m.vehicleInfo ?? "", m.cargo ?? "", m.notes ?? ""];
      return includeProduction ? [m.production?.name ?? "", ...row] : row;
    }),
  ]);
  await saveXlsx(wb, `haulage-${title.replace(/\s+/g, "-").toLowerCase()}.xlsx`);
}

// ── Tour Schedule ─────────────────────────────────────────────────────────────

type TourStopRow = { stopNumber: number; venue: { name: string; city: string | null; capacity: number | null } | null; loadInDate: string | null; performanceStart: string | null; performanceEnd: string | null; endDate: string | null; notes: string | null; advancingStatus?: string; contraEstimate?: number | null; contraActual?: number | null };

export async function exportTourSchedulePDF(productionName: string, stops: TourStopRow[], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`Tour Schedule — ${productionName}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);
  autoTable(doc, {
    startY: 32,
    head: [["Stop", "Venue", "City", "Capacity", "Load In", "First Performance", "Last Performance", "Get Out", "Notes"]],
    body: stops.map((s) => [
      String(s.stopNumber),
      s.venue?.name ?? "",
      s.venue?.city ?? "",
      s.venue?.capacity != null ? String(s.venue.capacity) : "",
      s.loadInDate ? fmtDate(s.loadInDate) : "",
      s.performanceStart ? fmtDate(s.performanceStart) : "",
      s.performanceEnd ? fmtDate(s.performanceEnd) : "",
      s.endDate ? fmtDate(s.endDate) : "",
      s.notes ?? "",
    ]),
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [10, 25, 65] },
    columnStyles: { 0: { halign: "center", cellWidth: 12 }, 3: { halign: "right" } },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(`tour-schedule-${productionName.replace(/\s+/g, "-").toLowerCase()}.pdf`);
}

export async function exportTourScheduleXLSX(productionName: string, stops: TourStopRow[]) {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Tour Schedule", [
    ["Stop", "Venue", "City", "Capacity", "Load In", "First Performance", "Last Performance", "Get Out", "Notes"],
    ...stops.map((s) => [
      s.stopNumber,
      s.venue?.name ?? "",
      s.venue?.city ?? "",
      s.venue?.capacity ?? "",
      s.loadInDate ? fmtDate(s.loadInDate) : "",
      s.performanceStart ? fmtDate(s.performanceStart) : "",
      s.performanceEnd ? fmtDate(s.performanceEnd) : "",
      s.endDate ? fmtDate(s.endDate) : "",
      s.notes ?? "",
    ]),
  ]);
  await saveXlsx(wb, `tour-schedule-${productionName.replace(/\s+/g, "-").toLowerCase()}.xlsx`);
}

export async function exportVenueStopPDF(productionName: string, stop: TourStopRow, productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const venueName = stop.venue?.name ?? `Stop ${stop.stopNumber}`;
  const doc = basePDF(`${productionName} — ${venueName}`, `Stop ${stop.stopNumber}${stop.venue?.city ? ` · ${stop.venue.city}` : ""}`, logo, prodLogo ?? undefined);
  const rows: [string, string][] = [];
  if (stop.venue?.city) rows.push(["City", stop.venue.city]);
  if (stop.venue?.capacity != null) rows.push(["Capacity", stop.venue.capacity.toLocaleString()]);
  if (stop.loadInDate) rows.push(["Load In", fmtDate(stop.loadInDate)]);
  if (stop.performanceStart) rows.push(["First Performance", fmtDate(stop.performanceStart)]);
  if (stop.performanceEnd && stop.performanceEnd !== stop.performanceStart) rows.push(["Last Performance", fmtDate(stop.performanceEnd)]);
  if (stop.endDate) rows.push(["Get Out", fmtDate(stop.endDate)]);
  if (stop.advancingStatus) rows.push(["Advancing Status", stop.advancingStatus.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())]);
  if (stop.contraEstimate != null) rows.push(["Contra Estimate", `£${stop.contraEstimate.toLocaleString()}`]);
  if (stop.contraActual != null) rows.push(["Contra Actual", `£${stop.contraActual.toLocaleString()}`]);
  autoTable(doc, {
    startY: 32,
    head: [["Field", "Value"]],
    body: rows,
    styles: { fontSize: 10, cellPadding: 3 },
    headStyles: { fillColor: [10, 25, 65] },
    columnStyles: { 0: { cellWidth: 50, fontStyle: "bold" } },
    margin: { left: 10, right: 10 },
  });
  if (stop.notes) {
    const finalY = (doc as WithAutoTable).lastAutoTable?.finalY ?? 60;
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 120);
    doc.text("Notes", 10, finalY + 10);
    doc.setTextColor(30, 30, 50);
    doc.setFontSize(9);
    const lines: string[] = doc.splitTextToSize(stop.notes, 190);
    doc.text(lines, 10, finalY + 16);
  }
  const slug = `${productionName}-${venueName}`.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").toLowerCase();
  addFooters(doc);
  doc.save(`venue-${slug}.pdf`);
}

// ── CDM Toolbox Talk Sign-off PDF ────────────────────────────────────────────

type ToolboxSig = { signeeName: string; employer?: string | null; position?: string | null; signeeDate: string; venueName?: string | null; agreedBriefing: boolean; agreedSafety: boolean; createdAt: string };

export async function exportToolboxSignoffPDF(productionName: string, sigs: ToolboxSig[], venueName?: string, productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const subtitle = venueName
    ? `${venueName} — Exported ${fmtDate(new Date().toISOString())}`
    : `Exported ${fmtDate(new Date().toISOString())}`;
  const doc = basePDF(`CDM Toolbox Talk Sign-off — ${productionName}`, subtitle, logo, prodLogo ?? undefined);

  const body = sigs.map(s => [
    s.signeeName,
    s.employer ?? "—",
    s.position ?? "—",
    fmtDate(s.signeeDate + "T12:00:00"),
    s.venueName ?? (venueName ?? "—"),
    s.agreedBriefing ? "Yes" : "No",
    s.agreedSafety ? "Yes" : "No",
    fmtDateTime(s.createdAt),
  ]);

  autoTable(doc, {
    startY: 32,
    head: [["Name", "Employer", "Position", "Date", "Venue", "CDM Briefing", "Safety Agree.", "Submitted At"]],
    body,
    styles: { fontSize: 8, cellPadding: 2.5, overflow: "linebreak" },
    headStyles: { fillColor: [10, 25, 65], fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: "bold" },
      1: { cellWidth: 38 },
      2: { cellWidth: 32 },
      3: { cellWidth: 24 },
      4: { cellWidth: 36 },
      5: { cellWidth: 20, halign: "center" },
      6: { cellWidth: 20, halign: "center" },
      7: { cellWidth: "auto" },
    },
    margin: { left: 10, right: 10 },
    alternateRowStyles: { fillColor: [245, 245, 250] },
  });

  const slug = productionName.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").toLowerCase();
  const venueSlug = venueName ? `-${venueName.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").toLowerCase()}` : "";
  addFooters(doc);
  doc.save(`cdm-signoffs-${slug}${venueSlug}.pdf`);
}

// ── Production Contact Sheet ─────────────────────────────────────────────────

type ProductionContact = { section?: string | null; name: string; company?: string | null; role?: string | null; phone?: string | null; email?: string | null; notes?: string | null };

export async function exportContactSheetPDF(productionName: string, contacts: ProductionContact[], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(`Contact Sheet — ${productionName}`, `Exported ${fmtDate(new Date().toISOString())}`, logo, prodLogo ?? undefined);

  // Group contacts by section, preserving order
  const sections = Array.from(new Set(contacts.map(c => c.section ?? "General")));
  const body: (string | { content: string; colSpan: number; styles: Record<string, unknown> } )[][] = [];
  for (const section of sections) {
    body.push([{ content: section, colSpan: 6, styles: { fillColor: [10, 25, 65], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8 } }]);
    for (const c of contacts.filter(x => (x.section ?? "General") === section)) {
      body.push([c.name, c.role ?? "", c.company ?? "", c.phone ?? "", c.email ?? "", c.notes ?? ""]);
    }
  }

  autoTable(doc, {
    startY: 32,
    head: [["Name", "Role / Title", "Company", "Phone", "Email", "Notes"]],
    body,
    styles: { fontSize: 9, cellPadding: 3, overflow: "linebreak" },
    headStyles: { fillColor: [10, 25, 65], fontSize: 9 },
    columnStyles: {
      0: { cellWidth: 40, fontStyle: "bold" },
      1: { cellWidth: 35 },
      2: { cellWidth: 40 },
      3: { cellWidth: 32 },
      4: { cellWidth: 50 },
      5: { cellWidth: "auto" },
    },
    margin: { left: 10, right: 10 },
    alternateRowStyles: { fillColor: [245, 245, 250] },
  });

  addFooters(doc);
  const slug = productionName.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").toLowerCase();
  doc.save(`contacts-${slug}.pdf`);
}

// ── Meeting Minutes ───────────────────────────────────────────────────────────

export async function exportMeetingMinutesPDF(
  meeting: { title: string; meetingDate: string; location?: string | null; agenda?: string | null; minutes?: string | null },
  attendees: string[],
  productionName: string,
  productionLogoUrl?: string | null,
) {
  const [logo, prodLogo] = await Promise.all([
    fetchLogoAsset(),
    productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null),
  ]);

  const dt = new Date(meeting.meetingDate);
  const dateStr = dt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const timeStr = dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const W = 210;

  // ── Header bar ──────────────────────────────────────────────────────────────
  doc.setFillColor(10, 25, 65);
  doc.rect(0, 0, W, 22, "F");

  let textX = 10;
  if (logo) {
    const maxH = 17; const maxW = 40;
    const aspect = logo.w / logo.h;
    let lh = maxH; let lw = lh * aspect;
    if (lw > maxW) { lw = maxW; lh = lw / aspect; }
    drawPsgLogo(doc, logo, 4, 2 + (maxH - lh) / 2, lw, lh);
    textX = 4 + lw + 4;
  }

  let titleX = W - 10;
  if (prodLogo) {
    const maxH = 15; const maxW = 30;
    const aspect = prodLogo.w / prodLogo.h;
    let lh = maxH; let lw = lh * aspect;
    if (lw > maxW) { lw = maxW; lh = lw / aspect; }
    const lx = W - 10 - lw;
    doc.addImage(prodLogo.dataUrl, "PNG", lx, 3 + (maxH - lh) / 2, lw, lh, undefined, "FAST");
    titleX = lx - 3;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("Production Solutions Group", textX, 14);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(productionName, titleX, 14, { align: "right" });

  // ── Meeting title ───────────────────────────────────────────────────────────
  doc.setTextColor(10, 25, 65);
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(meeting.title, 14, 34);

  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(80, 80, 100);
  doc.text(`${dateStr}  ·  ${timeStr}${meeting.location ? `  ·  ${meeting.location}` : ""}`, 14, 40);

  // ── Divider ─────────────────────────────────────────────────────────────────
  doc.setDrawColor(30, 38, 128);
  doc.setLineWidth(0.4);
  doc.line(14, 43, W - 14, 43);

  let y = 50;

  // ── Attendees ───────────────────────────────────────────────────────────────
  if (attendees.length > 0) {
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 38, 128);
    doc.text("ATTENDEES", 14, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(50, 50, 70);
    const lines = doc.splitTextToSize(attendees.join("  ·  "), W - 28);
    doc.text(lines, 14, y);
    y += lines.length * 5 + 4;
    doc.setDrawColor(220, 220, 230);
    doc.setLineWidth(0.2);
    doc.line(14, y, W - 14, y);
    y += 6;
  }

  // ── Section helper ──────────────────────────────────────────────────────────
  function addSection(label: string, body: string) {
    if (y > 265) { doc.addPage(); y = 20; }
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 38, 128);
    doc.text(label, 14, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(30, 30, 50);
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(body, W - 28);
    for (const line of lines) {
      if (y > 275) { doc.addPage(); y = 20; }
      doc.text(line, 14, y);
      y += 5.5;
    }
    y += 4;
  }

  if (meeting.agenda) addSection("AGENDA", meeting.agenda);
  if (meeting.minutes) addSection("MINUTES", meeting.minutes);

  addFooters(doc, false);
  const slug = meeting.title.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").toLowerCase();
  doc.save(`minutes-${slug}.pdf`);
}

// ── Production Spend ─────────────────────────────────────────────────────────

type PSGExpenseRow = { production: string; department: string; description: string; supplier: string | null; spent: number; paymentDue: string | null; invoicedToClient: boolean };
type HaulageRow = { production: string; haulageCompany: string; route: string; cargo: string | null; departureAt: string; actualCost: number | null; estimatedCost: number | null; invoicedToClient: boolean };
type ProdExpRow = { production: string; category: string; description: string; supplier: string | null; submittedBy: string | null; date: string | null; netAmount: number; vatAmount: number; status: string; invoicedToClient: boolean };

export async function exportProductionSpendPDF(
  psgExpenses: PSGExpenseRow[],
  haulageMovements: HaulageRow[],
  prodExpenses: ProdExpRow[],
  filterLabel: string,
) {
  const logo = await fetchLogoAsset();
  const doc = basePDF("Production Expenses", `${filterLabel} · Exported ${fmtDate(new Date().toISOString())}`, logo);

  const navy = [10, 25, 65] as [number, number, number];
  const fmtGBPLocal = (n: number | null) => n != null ? fmtGBP(n) : "—";

  let y = 32;

  // ── PSG Expenses ──────────────────────────────────────────────────────────
  if (psgExpenses.length > 0) {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...navy);
    doc.text(`PSG EXPENSES  ·  Total spent: ${fmtGBP(psgExpenses.reduce((s, e) => s + e.spent, 0))}`, 10, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [["Production", "Department", "Description", "Supplier", "Spent", "Payment Due", "Invoiced"]],
      body: psgExpenses.map(e => [
        e.production, e.department, e.description, e.supplier ?? "—",
        fmtGBP(e.spent), e.paymentDue ? fmtDate(e.paymentDue) : "—",
        e.invoicedToClient ? "Yes" : "—",
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: navy, textColor: [255, 255, 255] },
      columnStyles: { 4: { halign: "right" }, 6: { halign: "center" } },
      margin: { left: 10, right: 10 },
    });
    y = (doc as WithAutoTable).lastAutoTable.finalY + 8;
  }

  // ── Rechargeable Haulage ─────────────────────────────────────────────────
  if (haulageMovements.length > 0) {
    if (y > 170) { doc.addPage(); y = 15; }
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...navy);
    const totalHaulage = haulageMovements.reduce((s, m) => s + (m.actualCost ?? m.estimatedCost ?? 0), 0);
    doc.text(`RECHARGEABLE HAULAGE  ·  Total: ${fmtGBP(totalHaulage)}`, 10, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [["Production", "Haulage Company", "Route", "Cargo", "Departure", "Est. Cost", "Actual Cost", "Invoiced"]],
      body: haulageMovements.map(m => [
        m.production, m.haulageCompany,
        `${m.route}`, m.cargo ?? "—",
        fmtDate(m.departureAt),
        fmtGBPLocal(m.estimatedCost), fmtGBPLocal(m.actualCost),
        m.invoicedToClient ? "Yes" : "—",
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: navy, textColor: [255, 255, 255] },
      columnStyles: { 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "center" } },
      margin: { left: 10, right: 10 },
    });
    y = (doc as WithAutoTable).lastAutoTable.finalY + 8;
  }

  // ── Production Expenses ───────────────────────────────────────────────────
  if (prodExpenses.length > 0) {
    if (y > 170) { doc.addPage(); y = 15; }
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...navy);
    const totalProdExp = prodExpenses.reduce((s, e) => s + e.netAmount + e.vatAmount, 0);
    doc.text(`PRODUCTION EXPENSES  ·  Total (inc. VAT): ${fmtGBP(totalProdExp)}`, 10, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [["Production", "Category", "Description", "Supplier", "Submitted By", "Date", "Net", "Total (inc VAT)", "Status", "Invoiced"]],
      body: prodExpenses.map(e => [
        e.production, e.category, e.description, e.supplier ?? "—",
        e.submittedBy ?? "—", e.date ? fmtDate(e.date) : "—",
        fmtGBP(e.netAmount), fmtGBP(e.netAmount + e.vatAmount),
        e.status, e.invoicedToClient ? "Yes" : "—",
      ]),
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: navy, textColor: [255, 255, 255] },
      columnStyles: { 6: { halign: "right" }, 7: { halign: "right" }, 9: { halign: "center" } },
      margin: { left: 10, right: 10 },
    });
  }

  addFooters(doc);
  doc.save(`production-spend-${londonToday()}.pdf`);
}

/** Same rows as the PDF: one sheet per kind of spend, with totals, £ formats and real dates. */
export async function exportProductionSpendXLSX(
  psgExpenses: PSGExpenseRow[],
  haulageMovements: HaulageRow[],
  prodExpenses: ProdExpRow[],
  filterLabel: string,
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PSG Hub";
  wb.calcProperties.fullCalcOnLoad = true;
  const GBP = '£#,##0.00;[Red]-£#,##0.00;"–"';
  const day = (s: string | null) => (s ? new Date(s) : null);
  const yes = (b: boolean) => (b ? "Yes" : "");

  function sheet(name: string, header: string[], rows: (string | number | Date | null)[][], widths: number[], moneyCols: number[], dateCols: number[]) {
    const ws = wb.addWorksheet(name);
    ws.addRow([`Production expenses — ${filterLabel}`]);
    ws.addRow([`Exported ${fmtDate(new Date().toISOString())} from PSG Hub`]);
    ws.addRow([]);
    ws.addRow(header);
    rows.forEach(r => ws.addRow(r));
    const first = 5, last = 4 + rows.length;
    const total = ws.addRow(header.map((_, i) =>
      i === 0 ? "TOTAL" : moneyCols.includes(i + 1) && rows.length ? { formula: `SUM(${ws.getColumn(i + 1).letter}${first}:${ws.getColumn(i + 1).letter}${last})`, result: rows.reduce((s, r) => s + (Number(r[i]) || 0), 0) } : null,
    ));
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.eachRow(row => row.eachCell(c => { c.font = { name: "Arial", size: 10 }; }));
    moneyCols.forEach(c => { ws.getColumn(c).numFmt = GBP; });
    dateCols.forEach(c => { ws.getColumn(c).numFmt = "d mmm yyyy"; });
    ws.getRow(4).eachCell(c => {
      c.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1941" } };
    });
    total.eachCell(c => { c.font = { name: "Arial", size: 10, bold: true }; c.border = { top: { style: "thin" } }; });
    ws.getCell("A1").font = { name: "Arial", size: 13, bold: true, color: { argb: "FF0A1941" } };
    ws.getCell("A2").font = { name: "Arial", size: 9, color: { argb: "FF666666" } };
    ws.views = [{ state: "frozen", ySplit: 4 }];
    if (rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: header.length } };
  }

  if (psgExpenses.length)
    sheet("PSG expenses", ["Production", "Department", "Description", "Supplier", "Spent", "Payment due", "Invoiced to client"],
      psgExpenses.map(e => [e.production, e.department, e.description, e.supplier ?? "", e.spent, day(e.paymentDue), yes(e.invoicedToClient)]),
      [26, 20, 36, 22, 13, 13, 12], [5], [6]);
  if (haulageMovements.length)
    sheet("Rechargeable haulage", ["Production", "Haulage company", "Route", "Cargo", "Departure", "Estimated cost", "Actual cost", "Charge (actual, else estimate)", "Invoiced to client"],
      haulageMovements.map(m => [m.production, m.haulageCompany, m.route, m.cargo ?? "", day(m.departureAt), m.estimatedCost, m.actualCost, m.actualCost ?? m.estimatedCost ?? 0, yes(m.invoicedToClient)]),
      [26, 22, 34, 20, 13, 14, 14, 16, 12], [6, 7, 8], [5]);
  if (prodExpenses.length)
    sheet("Production expenses", ["Production", "Category", "Description", "Supplier", "Submitted by", "Date", "Net", "VAT", "Total inc VAT", "Status", "Invoiced to client"],
      prodExpenses.map(e => [e.production, e.category, e.description, e.supplier ?? "", e.submittedBy ?? "", day(e.date), e.netAmount, e.vatAmount, e.netAmount + e.vatAmount, e.status, yes(e.invoicedToClient)]),
      [26, 18, 36, 22, 18, 13, 13, 12, 14, 12, 12], [7, 8, 9], [6]);
  if (!wb.worksheets.length) wb.addWorksheet("No expenses").addRow(["Nothing matches the current filters."]);

  await saveXlsx(wb, `production-spend-${londonToday()}.xlsx`);
}

// ── Compliance pack for a tender (26 Nov 2026) ───────────────────────────────

type PackItem = { category: string; name: string; company: string; issuer: string | null; reference: string | null; cover: string | null; validTo: string | null; version: string | null; documents: number };

/** The chosen compliance register items as one table, for attaching to a bid with their documents. */
export async function exportCompliancePackPDF(title: string, items: PackItem[]) {
  const logo = await fetchLogoAsset();
  const doc = basePDF(title || "Compliance pack", `${items.length} item${items.length === 1 ? "" : "s"} · Exported ${fmtDate(new Date().toISOString())}`, logo);
  autoTable(doc, {
    startY: 32,
    head: [["Kind", "Item", "Company", "Issued by", "Reference", "Cover / version", "Valid to", "Docs"]],
    body: items.map(i => [i.category, i.name, i.company, i.issuer ?? "—", i.reference ?? "—", i.cover ?? i.version ?? "—", i.validTo ? fmtDate(i.validTo) : "—", String(i.documents)]),
    styles: { fontSize: 8, cellPadding: 2.5, overflow: "linebreak" },
    headStyles: { fillColor: [10, 25, 65], fontSize: 8 },
    columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 52, fontStyle: "bold" }, 2: { cellWidth: 30 }, 3: { cellWidth: 36 }, 4: { cellWidth: 32 }, 5: { cellWidth: 40 }, 6: { cellWidth: 24 }, 7: { cellWidth: "auto", halign: "center" } },
    margin: { left: 10, right: 10 },
    alternateRowStyles: { fillColor: [245, 245, 250] },
  });
  addFooters(doc);
  doc.save(`${(title || "compliance-pack").replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-]/g, "").toLowerCase()}.pdf`);
}

// ── Task lists (9 Dec 2026) ──────────────────────────────────────────────────

export type TaskExportRow = {
  title: string; description: string | null; status: string; priority: string; dueDate: string | null;
  assignee: string | null; requiresSignoff: boolean; signoffBy: string | null; signoffAt: string | null;
  doneBy: string | null; doneAt: string | null;
  /** My tasks export (10 Dec 2026): the show it's for; when given, a Show column replaces Assigned to */
  show?: string | null;
};
const TASK_STATUS: Record<string, string> = { todo: "To do", in_progress: "In progress", awaiting_signoff: "Awaiting sign-off", done: "Done" };
const TASK_PRIORITY: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };
const dueKey = (t: TaskExportRow) => (t.dueDate ? new Date(t.dueDate).getTime() : Number.MAX_SAFE_INTEGER);
const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** Open tasks first (soonest due, then most important), then done ones (latest first). */
export function orderTasksForExport(tasks: TaskExportRow[]) {
  const open = tasks.filter(t => t.status !== "done").sort((a, b) => dueKey(a) - dueKey(b) || (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1) || a.title.localeCompare(b.title));
  const done = tasks.filter(t => t.status === "done").sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  return { open, done };
}
const slug = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "tasks";

/** A production's task list as a branded PDF: navy header with both logos, a summary, an open-task
 *  table with tick boxes (overdue dates in red, high priority marked), then what's done and by whom. */
export async function exportTaskListPDF(productionName: string, listName: string, tasks: TaskExportRow[], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(productionName, undefined, logo, prodLogo ?? undefined);
  const { open, done } = orderTasksForExport(tasks);
  const byShow = tasks.some(t => t.show !== undefined);
  const who = (t: TaskExportRow) => (byShow ? t.show ?? "No show" : t.assignee ?? (t.status === "done" ? "" : "Not assigned"));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const overdue = open.filter(t => t.dueDate && new Date(t.dueDate) < today).length;

  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(10, 25, 65);
  doc.text(pdfText(listName), 10, 32);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(90, 90, 110);
  const bits = [`${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`, `${open.length} open`, `${done.length} done`];
  if (overdue) bits.push(`${overdue} overdue`);
  doc.text(pdfText(`${productionName}  ·  ${bits.join("  ·  ")}  ·  Exported ${fmtDateTime(new Date().toISOString())}`), 10, 38);
  // Progress bar
  const pct = tasks.length ? done.length / tasks.length : 0;
  doc.setFillColor(226, 230, 242); doc.roundedRect(10, 41.5, 277, 2.2, 1.1, 1.1, "F");
  if (pct > 0) { doc.setFillColor(43, 163, 107); doc.roundedRect(10, 41.5, Math.max(2.2, 277 * pct), 2.2, 1.1, 1.1, "F"); }

  const NAVY: [number, number, number] = [10, 25, 65];
  let y = 50;
  const heading = (text: string) => {
    if (y > 185) { doc.addPage(); drawHeaderBar(doc, productionName, logo, prodLogo ?? undefined); y = 30; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY);
    doc.text(pdfText(text), 10, y); y += 2.5;
  };
  const table = (rows: TaskExportRow[], isDone: boolean) => {
    autoTable(doc, {
      startY: y,
      head: [isDone
        ? ["", "Task", "Notes", byShow ? "Show" : "Assigned to", "Due", "Done by"]
        : ["", "Task", "Notes", byShow ? "Show" : "Assigned to", "Due", "Priority", "Status"]],
      body: rows.map(t => isDone
        ? ["", t.title, t.description ?? "", who(t), t.dueDate ? fmtDate(t.dueDate) : "", [t.doneBy, t.doneAt ? fmtDate(t.doneAt) : null].filter(Boolean).join(", ")]
        : ["", t.title, t.description ?? "", who(t), t.dueDate ? fmtDate(t.dueDate) : "", TASK_PRIORITY[t.priority] ?? t.priority,
          TASK_STATUS[t.status] ?? t.status]),
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 }, lineColor: [221, 226, 238], lineWidth: 0.2, textColor: [30, 30, 45], valign: "top" },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
      alternateRowStyles: { fillColor: [246, 248, 252] },
      columnStyles: isDone
        ? { 0: { cellWidth: 8 }, 1: { cellWidth: 70, fontStyle: "bold" }, 2: { cellWidth: 95, textColor: [90, 90, 110] }, 3: { cellWidth: 36 }, 4: { cellWidth: 24 }, 5: { cellWidth: 44 } }
        : { 0: { cellWidth: 8 }, 1: { cellWidth: 70, fontStyle: "bold" }, 2: { cellWidth: 82, textColor: [90, 90, 110] }, 3: { cellWidth: 36 }, 4: { cellWidth: 24 }, 5: { cellWidth: 19 }, 6: { cellWidth: 38 } },
      margin: { left: 10, right: 10, top: 26 },
      didParseCell: d => {
        if (d.section !== "body") return;
        const t = rows[d.row.index];
        if (isDone) { d.cell.styles.textColor = d.column.index === 1 ? [110, 110, 125] : d.cell.styles.textColor; return; }
        if (d.column.index === 4 && t.dueDate && new Date(t.dueDate) < today) { d.cell.styles.textColor = [200, 30, 30]; d.cell.styles.fontStyle = "bold"; }
        if (d.column.index === 5 && t.priority === "high") { d.cell.styles.textColor = [200, 90, 0]; d.cell.styles.fontStyle = "bold"; }
        if (d.column.index === 6 && t.status === "awaiting_signoff") d.cell.styles.textColor = [150, 100, 0];
      },
      didDrawCell: d => {
        if (d.section !== "body" || d.column.index !== 0) return;
        const s = 3.4, x = d.cell.x + (d.cell.width - s) / 2, yy = d.cell.y + 2.2;
        doc.setDrawColor(...NAVY); doc.setLineWidth(0.3); doc.rect(x, yy, s, s);
        if (isDone) { doc.setDrawColor(43, 163, 107); doc.setLineWidth(0.6); doc.line(x + 0.7, yy + 1.8, x + 1.4, yy + 2.6); doc.line(x + 1.4, yy + 2.6, x + 2.8, yy + 0.8); }
      },
      didDrawPage: d => { if (d.pageNumber > 1) drawHeaderBar(doc, productionName, logo, prodLogo ?? undefined); },
    });
    y = (doc as WithAutoTable).lastAutoTable.finalY + 9;
  };

  if (open.length) { heading(`To do (${open.length})`); table(open, false); }
  if (done.length) { heading(`Done (${done.length})`); table(done, true); }
  if (!tasks.length) { doc.setFontSize(10); doc.setTextColor(90, 90, 110); doc.text("No tasks on this list yet.", 10, y); }
  addFooters(doc);
  doc.save(`tasks-${slug(productionName)}-${slug(listName)}.pdf`);
}

export async function exportTaskListXLSX(productionName: string, listName: string, tasks: TaskExportRow[]) {
  const { open, done } = orderTasksForExport(tasks);
  const byShow = tasks.some(t => t.show !== undefined);
  const wb = new ExcelJS.Workbook();
  addSheet(wb, listName.slice(0, 31).replace(/[\\/?*[\]:]/g, " ") || "Tasks", [
    [...(byShow ? ["Show"] : []), "Task", "Notes", "Assigned to", "Due", "Priority", "Status", "Done by", "Done on", "Needs sign-off", "Signed off by"],
    ...[...open, ...done].map(t => [
      ...(byShow ? [t.show ?? "No show"] : []), t.title, t.description ?? "", t.assignee ?? "", t.dueDate ? fmtDate(t.dueDate) : "", TASK_PRIORITY[t.priority] ?? t.priority,
      TASK_STATUS[t.status] ?? t.status, t.doneBy ?? "", t.doneAt ? fmtDate(t.doneAt) : "", t.requiresSignoff ? "Yes" : "No",
      [t.signoffBy, t.signoffAt ? fmtDate(t.signoffAt) : null].filter(Boolean).join(", "),
    ]),
  ]);
  await saveXlsx(wb, `tasks-${slug(productionName)}-${slug(listName)}.xlsx`);
}

// ── Performance calendar (10 Dec 2026) ───────────────────────────────────────

export type PerfCalDay = { date: string; inRun: boolean; evening: boolean; matinee: boolean; shows?: { kind: "matinee" | "matinee2" | "evening"; time: string | null }[] };

/** A show's run as a branded calendar: Mon–Sun weeks, each day marked Matinee / Evening or Dark,
 *  month names where a month starts, totals at the top. For sending to a venue or the company. */
export async function exportPerformanceCalendarPDF(productionName: string, weeks: PerfCalDay[][], productionLogoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), productionLogoUrl ? fetchLogoAsset(productionLogoUrl) : Promise.resolve(null)]);
  const doc = basePDF(productionName, undefined, logo, prodLogo ?? undefined);
  const days = weeks.flat();
  const run = days.filter(d => d.inRun);
  // Each day's shows in running order, with times (15 Dec 2026: three-show days)
  const showsOf = (d: PerfCalDay) => d.shows ?? [...(d.matinee ? [{ kind: "matinee" as const, time: null }] : []), ...(d.evening ? [{ kind: "evening" as const, time: null }] : [])];
  const all = run.flatMap(showsOf);
  const eve = all.filter(x => x.kind === "evening").length, mat = all.length - eve;
  const shows = all.length;
  const MAT2: [number, number, number] = [192, 38, 211];
  const NAVY: [number, number, number] = [10, 25, 65];
  const EVE: [number, number, number] = [37, 99, 235], MAT: [number, number, number] = [124, 58, 237];
  const fmtLong = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...NAVY);
  doc.text("Performance calendar", 10, 32);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(90, 90, 110);
  const first = run[0]?.date, last = run[run.length - 1]?.date;
  const bits = [first && last ? `${fmtLong(first)} to ${fmtLong(last)}` : null, `${shows} ${shows === 1 ? "performance" : "performances"}`, `${eve} evening${eve === 1 ? "" : "s"}`, `${mat} matinee${mat === 1 ? "" : "s"}`].filter(Boolean);
  doc.text(pdfText(`${productionName}  ·  ${bits.join("  ·  ")}`), 10, 38);

  // Key
  const key = (x: number, c: [number, number, number], label: string) => {
    doc.setFillColor(...c); doc.roundedRect(x, 41.3, 7, 3.6, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(6.5); doc.setTextColor(255, 255, 255); doc.text(label[0], x + 3.5, 43.9, { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 110); doc.text(label, x + 9, 44);
  };
  const hasMat2 = all.some(x => x.kind === "matinee2");
  key(10, MAT, "Matinee"); if (hasMat2) key(36, MAT2, "2nd matinee");
  const kx = hasMat2 ? 66 : 36;
  key(kx, EVE, "Evening");
  doc.setFillColor(243, 244, 248); doc.setDrawColor(221, 226, 238); doc.roundedRect(kx + 26, 41.3, 7, 3.6, 0.8, 0.8, "FD");
  doc.setFontSize(8); doc.setTextColor(90, 90, 110); doc.text("Dark", kx + 35, 44);

  const top0 = 50, left = 10, colW = 277 / 7, headH = 6, pageBottom = 200;
  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const most = Math.max(2, ...days.map(d => showsOf(d).length));
  const rowH = Math.max(most > 2 ? 24 : 16, Math.min(26, (pageBottom - top0 - headH) / Math.max(1, weeks.length)));
  const drawHead = (y: number) => {
    DOW.forEach((d, i) => {
      doc.setFillColor(...NAVY); doc.rect(left + i * colW, y, colW, headH, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255);
      doc.text(d, left + i * colW + colW / 2, y + 4.1, { align: "center" });
    });
    return y + headH;
  };
  let y = drawHead(top0);
  for (const week of weeks) {
    if (y + rowH > pageBottom) { doc.addPage(); drawHeaderBar(doc, productionName, logo, prodLogo ?? undefined); y = drawHead(28); }
    week.forEach((d, i) => {
      const x = left + i * colW;
      const dt = new Date(`${d.date}T12:00:00`);
      const on = d.inRun && (d.evening || d.matinee);
      doc.setDrawColor(221, 226, 238); doc.setLineWidth(0.2);
      if (!d.inRun) doc.setFillColor(255, 255, 255);
      else if (on) doc.setFillColor(246, 248, 255);
      else doc.setFillColor(243, 244, 248);
      doc.rect(x, y, colW, rowH, "FD");
      // Date, with the month name on the 1st and on the first day shown
      const showMonth = dt.getDate() === 1 || (weeks[0] === week && i === 0);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9.5);
      doc.setTextColor(...(d.inRun ? NAVY : [190, 195, 210] as [number, number, number]));
      doc.text(String(dt.getDate()), x + 2, y + 4.6);
      const dateW = doc.getTextWidth(String(dt.getDate()));
      if (showMonth) {
        doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120, 125, 145);
        doc.text(dt.toLocaleDateString("en-GB", { month: "short" }).toUpperCase(), x + 2 + dateW + 1.2, y + 4.6);
      }
      if (!d.inRun) return;
      // Matinee and evening pills, or Dark
      let py = y + 7.2;
      const pill = (c: [number, number, number], label: string) => {
        doc.setFillColor(...c); doc.roundedRect(x + 2, py, colW - 4, 4.4, 1, 1, "F");
        doc.setFont("helvetica", "bold"); doc.setFontSize(7); doc.setTextColor(255, 255, 255);
        doc.text(label, x + colW / 2, py + 3.1, { align: "center" });
        py += 5.4;
      };
      for (const x of showsOf(d)) {
        const name = x.kind === "evening" ? "Evening" : x.kind === "matinee2" ? "2nd mat" : "Matinee";
        pill(x.kind === "evening" ? EVE : x.kind === "matinee2" ? MAT2 : MAT, x.time ? `${name} ${x.time}` : name);
      }
      if (!on) { doc.setFont("helvetica", "italic"); doc.setFontSize(7.5); doc.setTextColor(140, 145, 160); doc.text("Dark", x + colW / 2, y + rowH / 2 + 2.5, { align: "center" }); }
    });
    y += rowH;
  }
  addFooters(doc);
  doc.save(`performance-calendar-${slug(productionName)}.pdf`);
}

// ── Supplier register (10 Dec 2026) ──────────────────────────────────────────

export type SupplierExportRow = {
  name: string; category: string; contactName: string | null; phone: string | null; email: string | null;
  website: string | null; address: string | null; paymentTermsDays: number | null; accountRef: string | null; defaultNominal: string | null; notes: string | null;
};

/** The Supplier register (or what the filter shows) as a branded PDF, A-Z with contacts, terms and Sage codes. */
export async function exportSupplierRegisterPDF(rows: SupplierExportRow[], showing: string) {
  const logo = await fetchLogoAsset();
  const doc = basePDF("Supplier register", undefined, logo);
  const NAVY: [number, number, number] = [10, 25, 65];
  const list = [...rows].sort((a, b) => a.name.localeCompare(b.name));
  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...NAVY);
  doc.text("Supplier register", 10, 32);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(90, 90, 110);
  doc.text(pdfText(`${list.length} supplier${list.length === 1 ? "" : "s"}  ·  ${showing}  ·  Exported ${fmtDateTime(new Date().toISOString())}`), 10, 38);
  autoTable(doc, {
    startY: 43,
    head: [["Supplier", "Category", "Contact", "Phone", "Email", "Address", "Terms", "Sage code", "Nominal"]],
    body: list.map(s => [
      s.name, s.category ? s.category[0].toUpperCase() + s.category.slice(1) : "", s.contactName ?? "", s.phone ?? "", s.email ?? "",
      (s.address ?? "").replace(/\s*\n\s*/g, ", "), s.paymentTermsDays != null ? `${s.paymentTermsDays} days` : "30 days",
      s.accountRef ?? "", s.defaultNominal ?? "",
    ]),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: { top: 2, bottom: 2, left: 2, right: 2 }, lineColor: [221, 226, 238], lineWidth: 0.2, textColor: [30, 30, 45], valign: "top" },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [246, 248, 252] },
    columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" }, 1: { cellWidth: 20 }, 2: { cellWidth: 26 }, 3: { cellWidth: 25 }, 4: { cellWidth: 54, fontSize: 7.5 }, 5: { cellWidth: 54, textColor: [90, 90, 110] }, 6: { cellWidth: 16 }, 7: { cellWidth: 21 }, 8: { cellWidth: 19 } },
    margin: { left: 10, right: 10, top: 26 },
    didParseCell: d => {
      // Default terms (blank on the supplier) are shown greyed so they aren't mistaken for an agreed 30
      if (d.section === "body" && d.column.index === 6 && list[d.row.index].paymentTermsDays == null) d.cell.styles.textColor = [160, 160, 175];
    },
    didDrawPage: d => { if (d.pageNumber > 1) drawHeaderBar(doc, "Supplier register", logo); },
  });
  addFooters(doc);
  doc.save(`supplier-register-${londonToday()}.pdf`);
}

export async function exportSupplierRegisterXLSX(rows: SupplierExportRow[]) {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Suppliers", [
    ["Supplier", "Category", "Contact", "Phone", "Email", "Website", "Address", "Payment terms (days)", "Sage account code", "Default nominal", "Notes"],
    ...[...rows].sort((a, b) => a.name.localeCompare(b.name)).map(s => [
      s.name, s.category, s.contactName ?? "", s.phone ?? "", s.email ?? "", s.website ?? "", (s.address ?? "").replace(/\s*\n\s*/g, ", "),
      s.paymentTermsDays ?? "", s.accountRef ?? "", s.defaultNominal ?? "", s.notes ?? "",
    ]),
  ]);
  await saveXlsx(wb, `supplier-register-${londonToday()}.xlsx`);
}

// ── Calendar month (10 Dec 2026) ─────────────────────────────────────────────

export type CalendarExportEvent = { title: string; production: string | null; type: string; startDate: string; endDate: string | null; color: string; evening?: boolean; matinee?: boolean };
const CAL_TYPE: Record<string, string> = { key_date: "Key date", task: "Task", tour_stop: "Tour stop", performance: "Performance", crew: "Crew booked", meeting: "Meeting" };
const hexRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [37, 99, 235];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** One month of the Calendar page as a branded PDF: the month grid with each day's events in its show's
 *  colour (starts in full, later days of a longer event marked "cont."), then the month's events as a list. */
export async function exportCalendarMonthPDF(year: number, month: number, events: CalendarExportEvent[], showing: string) {
  const logo = await fetchLogoAsset();
  const monthName = new Date(year, month, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const doc = basePDF(`Calendar — ${monthName}`, undefined, logo);
  const NAVY: [number, number, number] = [10, 25, 65];
  const pad = (n: number) => String(n).padStart(2, "0");
  const days = new Date(year, month + 1, 0).getDate();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const start = `${year}-${pad(month + 1)}-01`, end = `${year}-${pad(month + 1)}-${pad(days)}`;
  const inMonth = events.filter(e => e.startDate.slice(0, 10) <= end && (e.endDate ?? e.startDate).slice(0, 10) >= start)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
  const today = londonToday();

  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...NAVY);
  doc.text(pdfText(monthName), 10, 32);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(90, 90, 110);
  doc.text(pdfText(`${inMonth.length} event${inMonth.length === 1 ? "" : "s"}  ·  ${showing}  ·  Exported ${fmtDateTime(new Date().toISOString())}`), 10, 38);

  const left = 10, top = 43, colW = 277 / 7, headH = 6;
  const weeks = Math.ceil((first + days) / 7);
  const rowH = (200 - top - headH) / weeks;
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d, i) => {
    doc.setFillColor(...NAVY); doc.rect(left + i * colW, top, colW, headH, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255);
    doc.text(d, left + i * colW + colW / 2, top + 4.1, { align: "center" });
  });
  const lineH = 3.9, maxLines = Math.max(1, Math.floor((rowH - 7) / lineH));
  for (let cell = 0; cell < weeks * 7; cell++) {
    const x = left + (cell % 7) * colW, y = top + headH + Math.floor(cell / 7) * rowH;
    const day = cell - first + 1;
    const real = day >= 1 && day <= days;
    const ds = real ? `${year}-${pad(month + 1)}-${pad(day)}` : "";
    doc.setDrawColor(221, 226, 238); doc.setLineWidth(0.2);
    doc.setFillColor(...(real ? (cell % 7 >= 5 ? [248, 249, 252] : [255, 255, 255]) as [number, number, number] : [243, 244, 248] as [number, number, number]));
    doc.rect(x, y, colW, rowH, "FD");
    if (!real) continue;
    if (ds === today) { doc.setDrawColor(...NAVY); doc.setLineWidth(0.6); doc.rect(x + 0.3, y + 0.3, colW - 0.6, rowH - 0.6); }
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...NAVY);
    doc.text(String(day), x + 1.8, y + 4.2);
    const on = inMonth.filter(e => e.startDate.slice(0, 10) <= ds && (e.endDate ?? e.startDate).slice(0, 10) >= ds);
    on.slice(0, on.length > maxLines ? maxLines - 1 : maxLines).forEach((e, k) => {
      const ly = y + 6.2 + k * lineH;
      const c = hexRgb(e.color);
      const begins = e.startDate.slice(0, 10) === ds;
      doc.setFillColor(...c); doc.rect(x + 1.5, ly, 0.9, 3.1, "F");
      doc.setFont("helvetica", begins ? "bold" : "normal"); doc.setFontSize(6.6);
      doc.setTextColor(...(begins ? [30, 30, 45] : [140, 145, 160]) as [number, number, number]);
      const label = (begins ? "" : "cont. ") + (e.type === "performance" && e.evening === false && e.matinee ? "Matinee: " : "") + e.title;
      const fit = doc.splitTextToSize(pdfText(label), colW - 4.5)[0] ?? "";
      doc.text(fit, x + 3.2, ly + 2.4);
    });
    if (on.length > maxLines) {
      doc.setFont("helvetica", "italic"); doc.setFontSize(6.6); doc.setTextColor(120, 125, 145);
      doc.text(`+${on.length - (maxLines - 1)} more`, x + 3.2, y + 6.2 + (maxLines - 1) * lineH + 2.4);
    }
  }

  // The month's events as a list, with dates, show and kind
  if (inMonth.length) {
    doc.addPage(); drawHeaderBar(doc, `Calendar — ${monthName}`, logo);
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY);
    doc.text(pdfText(`Everything in ${monthName}`), 10, 30);
    const span = (e: CalendarExportEvent) => {
      const s = e.startDate.slice(0, 10), t = (e.endDate ?? e.startDate).slice(0, 10);
      return s === t ? fmtDate(s) : `${fmtDate(s)} to ${fmtDate(t)}`;
    };
    autoTable(doc, {
      startY: 34,
      head: [["", "When", "What", "Show", "Kind"]],
      body: inMonth.map(e => ["", span(e), e.title, e.production ?? "", e.type === "performance" && e.evening === false && e.matinee ? "Matinee only" : CAL_TYPE[e.type] ?? e.type]),
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 2, lineColor: [221, 226, 238], lineWidth: 0.2, textColor: [30, 30, 45] },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [246, 248, 252] },
      columnStyles: { 0: { cellWidth: 4 }, 1: { cellWidth: 52 }, 2: { cellWidth: 110, fontStyle: "bold" }, 3: { cellWidth: 70 }, 4: { cellWidth: 41 } },
      margin: { left: 10, right: 10, top: 26 },
      didDrawCell: d => { if (d.section === "body" && d.column.index === 0) { doc.setFillColor(...hexRgb(inMonth[d.row.index].color)); doc.rect(d.cell.x, d.cell.y, d.cell.width, d.cell.height, "F"); } },
      didDrawPage: d => { if (d.pageNumber > 2) drawHeaderBar(doc, `Calendar — ${monthName}`, logo); },
    });
  }
  addFooters(doc);
  doc.save(`calendar-${year}-${pad(month + 1)}.pdf`);
}
