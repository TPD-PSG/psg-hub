// Rooming list PDF (14 Dec 2026): a page per hotel, for the hotel. Portrait, PSG header, no money.
import jsPDF from "jspdf";
import { autoTable, addFooters, fetchLogoAsset } from "@/lib/exports";
import { fmtDate } from "@/lib/format";
import { roomingLists, type RoomRow } from "@/lib/roomingListCore";

type HotelLine = { id: number; name: string; address?: string | null; postcode?: string | null; phone?: string | null; email?: string | null };

export async function downloadRoomingLists(show: string, rows: RoomRow[], hotels: HotelLine[], contact: string | null, onlyHotelId?: number) {
  const lists = roomingLists(rows).filter(l => !onlyHotelId || l.hotelId === onlyHotelId);
  if (!lists.length) return;
  const logo = await fetchLogoAsset();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  lists.forEach((l, i) => {
    if (i) doc.addPage();
    const h = hotels.find(x => x.id === l.hotelId);
    doc.setFillColor(10, 25, 65); doc.rect(0, 0, 210, 22, "F");
    if (logo) try { doc.addImage(logo.dataUrl, logo.dataUrl.startsWith("data:image/jpeg") ? "JPEG" : "PNG", 10, 4, logo.w * (14 / logo.h), 14); } catch { /* no logo */ }
    doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text("Rooming list", 200, 10, { align: "right" });
    doc.setFontSize(9); doc.text(show, 200, 16, { align: "right" });
    doc.setTextColor(0, 0, 0); doc.setFontSize(12); doc.text(h?.name ?? "Hotel", 10, 32);
    doc.setFontSize(9); doc.setTextColor(70, 70, 70);
    const lines = [[h?.address, h?.postcode].filter(Boolean).join(", "), [h?.phone, h?.email].filter(Boolean).join(" · ")].filter(Boolean);
    lines.forEach((t, k) => doc.text(t, 10, 38 + k * 5));
    let y = 38 + lines.length * 5 + 2;
    doc.text(`${l.guests.length} guest${l.guests.length === 1 ? "" : "s"} · ${l.roomNights} room night${l.roomNights === 1 ? "" : "s"}${contact ? ` · Questions to ${contact}` : ""}`, 10, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [["Guest", "Room type", "Check in", "Check out", "Nights", "Booking ref", "Notes"]],
      body: l.guests.map(g => [g.guest, g.roomType ?? "", fmtDate(g.checkIn), fmtDate(g.checkOut), String(g.nights), g.ref ?? "", g.notes ?? ""]),
      styles: { fontSize: 8.5, cellPadding: 2 }, headStyles: { fillColor: [10, 25, 65] }, margin: { left: 10, right: 10 },
    });
    const after = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20;
    autoTable(doc, {
      startY: after + 6,
      head: [["Night of", "Rooms"]],
      body: l.nights.map(n => [new Date(`${n.night}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }), String(n.rooms)]),
      styles: { fontSize: 8.5, cellPadding: 1.6 }, headStyles: { fillColor: [10, 25, 65] }, margin: { left: 10 }, tableWidth: 70,
    });
  });
  addFooters(doc, false);
  doc.save(`rooming-list-${show.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`);
}
