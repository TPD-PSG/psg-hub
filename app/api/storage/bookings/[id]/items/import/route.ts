// Storage, stage 4 (9 Dec 2026): faster ways in.
//  GET: TWS builds with pieces in store (this booking's client first), to copy from.
//  POST { kind: "file", name, dataUrl }: read an Excel or CSV load list; returns the rows to check (nothing saved).
//  POST { kind: "tws", jobId, spaceId }: check in the build's pieces still in store, with sizes, weights and packing photos.
//  POST { kind: "rentals", barcodes, spaceId }: check in Rentals units; their barcode is the item's code.
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { storageViewer } from "@/lib/storageServer";
import { syncDeposits } from "@/lib/storageBookingServer";
import { ItemInputError, parseCsv, readLoadList, type ItemIn } from "@/lib/storageItemsCore";
import { bookingForItems, bookingItems, copyPhoto, createItem, idOf, itemError, openCheckIn, readyForItems, spaceFor } from "@/lib/storageItemsServer";

export const dynamic = "force-dynamic";

async function booking(params: Promise<{ id: string }>) {
  const id = idOf((await params).id);
  return id ? bookingForItems(id) : null;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const b = await booking(params);
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const jobs = await prisma.job.findMany({
    where: { storedPieces: { some: { outAt: null } } },
    select: { id: true, number: true, title: true, clientId: true, client: { select: { name: true } }, _count: { select: { storedPieces: { where: { outAt: null } } } } },
    orderBy: { id: "desc" }, take: 100,
  });
  jobs.sort((a, z) => Number(z.clientId === b.clientId && !!b.clientId) - Number(a.clientId === b.clientId && !!b.clientId));
  return NextResponse.json({ jobs: jobs.map(j => ({ id: j.id, number: j.number, title: j.title, client: j.client?.name ?? null, pieces: j._count.storedPieces, theirs: !!b.clientId && j.clientId === b.clientId })) });
}

/** The first sheet of a workbook, or a CSV, as rows of cells. */
async function rowsOf(name: string, buf: Buffer): Promise<unknown[][]> {
  if (/\.csv$/i.test(name)) return parseCsv(buf.toString("utf8").replace(/^﻿/, ""));
  if (!/\.xlsx$/i.test(name)) throw new ItemInputError("Send an Excel (.xlsx) or CSV file");
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new ItemInputError("That Excel file couldn't be opened"); }
  const ws = wb.worksheets[0];
  if (!ws) throw new ItemInputError("That workbook has no sheets");
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const cells: unknown[] = [];
    for (let c = 1; c <= Math.min(row.cellCount, 40); c++) {
      const cell = row.getCell(c);
      cells.push(typeof cell.value === "number" ? cell.value : cell.text);
    }
    rows[n - 1] = cells;
  });
  return Array.from(rows, r => r ?? []);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const body = await req.json().catch(() => ({}));
  await syncDeposits();
  const b = await booking(params);
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    if (body.kind === "file") {
      const m = typeof body.dataUrl === "string" ? /^data:[^;,]*(;base64)?,([\s\S]*)$/.exec(body.dataUrl) : null;
      if (!m || typeof body.name !== "string") throw new ItemInputError("Choose a file");
      const buf = Buffer.from(m[2], m[1] ? "base64" : "utf8");
      if (buf.length > 5 * 1024 * 1024) throw new ItemInputError("That file is too big (5 MB at most)");
      const read = readLoadList(await rowsOf(body.name, buf));
      if ("error" in read) throw new ItemInputError(read.error);
      return NextResponse.json(read);
    }

    const block = await readyForItems(b);
    if (block) return NextResponse.json({ error: block }, { status: 409 });

    if (body.kind === "tws") {
      const pieces = await prisma.storedPiece.findMany({
        where: { jobId: Number(body.jobId) || 0, outAt: null },
        select: { id: true, name: true, quantity: true, lengthMm: true, widthMm: true, heightMm: true, weightKg: true, notes: true, job: { select: { number: true } } },
        orderBy: { id: "asc" },
      });
      if (!pieces.length) throw new ItemInputError("That build has no pieces in store");
      const already = new Set((await prisma.storageItem.findMany({ where: { storedPieceId: { in: pieces.map(p => p.id) } }, select: { storedPieceId: true } })).map(i => i.storedPieceId));
      const todo = pieces.filter(p => !already.has(p.id));
      if (!todo.length) throw new ItemInputError("Every piece from that build is already in storage");
      const space = spaceFor(b, body.spaceId, false);
      const moveId = await openCheckIn(b.id, v.userId);
      const packs = await prisma.piecePackage.findMany({ where: { storedPieceId: { in: todo.map(p => p.id) } }, select: { storedPieceId: true, itemNumber: true, photoId: true } });
      const made = [];
      for (const p of todo) {
        const pack = packs.find(x => x.storedPieceId === p.id);
        const item: Partial<ItemIn> = {
          name: p.name.slice(0, 160), kind: "scenery", quantity: Math.max(1, p.quantity), lengthMm: p.lengthMm, widthMm: p.widthMm, heightMm: p.heightMm,
          weightKg: p.weightKg, clientRef: `${p.job?.number ?? "TWS"}${pack?.itemNumber ? ` item ${pack.itemNumber}` : ""}`, condition: "unchecked", notes: p.notes?.slice(0, 1000) ?? null,
        };
        const it = await createItem(b, item, space.id, moveId, v.userId, { source: "tws", storedPieceId: p.id });
        made.push(it);
        if (pack?.photoId) {
          const ph = await prisma.spacePhoto.findUnique({ where: { id: pack.photoId }, select: { fileKey: true, data: true, mime: true } });
          const buf = ph ? await loadFile(ph.fileKey, ph.data).catch(() => null) : null;
          if (ph && buf) await copyPhoto(it.id, { mime: ph.mime, buffer: buf, name: `${p.name.slice(0, 60)}.${ph.mime.split("/")[1] ?? "jpg"}` });
        }
      }
      return NextResponse.json({ made, skipped: pieces.length - todo.length, ...(await bookingItems(b.id)) }, { status: 201 });
    }

    if (body.kind === "rentals") {
      const codes: string[] = Array.isArray(body.barcodes) ? [...new Set(body.barcodes.map((c: unknown) => String(c ?? "").trim()).filter(Boolean))] as string[] : [];
      if (!codes.length) throw new ItemInputError("Scan or type the barcodes, one per line");
      if (codes.length > 300) throw new ItemInputError("300 units at most at once");
      const units = await prisma.rentalUnit.findMany({ where: { barcode: { in: codes } }, select: { id: true, barcode: true, serial: true, product: { select: { name: true } } } });
      const missing = codes.filter(c => !units.some(u => u.barcode === c));
      if (missing.length) throw new ItemInputError(`Not Rentals barcodes: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? ` and ${missing.length - 10} more` : ""}`);
      const inStore = await prisma.storageItem.findMany({ where: { code: { in: codes } }, select: { code: true } });
      if (inStore.length) throw new ItemInputError(`Already in storage: ${inStore.map(i => i.code).join(", ")}`);
      const space = spaceFor(b, body.spaceId, false);
      const moveId = await openCheckIn(b.id, v.userId);
      const made = [];
      for (const u of units) made.push(await createItem(b, { name: u.product.name.slice(0, 160), kind: "kit", quantity: 1, clientRef: u.serial, condition: "good" }, space.id, moveId, v.userId, { source: "rentals", rentalUnitId: u.id, code: u.barcode }));
      return NextResponse.json({ made, ...(await bookingItems(b.id)) }, { status: 201 });
    }
    throw new ItemInputError("Import from a file, a TWS build or Rentals");
  } catch (e) { return itemError(e); }
}
