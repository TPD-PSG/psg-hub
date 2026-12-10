// Group H&S stage 7 part 2: a venue's own RAMS, kept on the show's pack. GET ?tourStopId= opens it;
// POST (form: tourStopId, file) uploads it and marks it received; DELETE ?tourStopId= takes it off.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { venueRow } from "@/lib/hsPackParts";
import { ramsFileProblem } from "@/lib/hsShowCore";
import { loadPack } from "../../../load";

export const dynamic = "force-dynamic";
const stopOf = (v: unknown) => (v == null || v === "" || v === "own" ? null : Number(v));

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const row = await prisma.hsPackVenue.findFirst({ where: { packId: r.pack.id, tourStopId: stopOf(new URL(req.url).searchParams.get("tourStopId")) } });
  const bytes = row?.fileName ? await loadFile(row.fileKey, row.fileData).catch(() => null) : null;
  if (!row || !bytes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(row.fileMime, row.fileName, { "Cache-Control": "private, no-store" }) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose the venue's RAMS file" }, { status: 400 });
  const bad = ramsFileProblem(file);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const v = await venueRow(r.pack, stopOf(form?.get("tourStopId")));
  if (!v) return NextResponse.json({ error: "Pick one of the show's venues" }, { status: 400 });
  const stored = await saveFile("hs-venue-rams", file.name || "venue-rams.pdf", await file.arrayBuffer(), file.type);
  const old = v.row.fileKey;
  await prisma.hsPackVenue.update({ where: { id: v.row.id }, data: { fileName: (file.name || "Venue RAMS").slice(0, 200), fileMime: file.type, fileKey: stored.key, fileData: stored.base64, receivedAt: new Date(), askedAt: v.row.askedAt ?? new Date() } });
  if (old && old !== stored.key) await removeFile(old).catch(() => {});
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const row = await prisma.hsPackVenue.findFirst({ where: { packId: r.pack.id, tourStopId: stopOf(new URL(req.url).searchParams.get("tourStopId")) } });
  if (!row?.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.hsPackVenue.update({ where: { id: row.id }, data: { fileName: null, fileMime: null, fileKey: null, fileData: null, receivedAt: null } });
  await removeFile(row.fileKey).catch(() => {});
  return NextResponse.json({ ok: true });
}
