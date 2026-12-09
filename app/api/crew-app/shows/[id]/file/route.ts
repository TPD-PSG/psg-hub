// Phone apps stage 4 (9 Dec 2026): open a show's file in the app: an H&S document to sign (?hs=ID) or a venue
// document the office chose for crew (?venueDoc=ID). Only for crew who can see the show.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { showFor } from "@/lib/showCrew";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const pid = Number((await params).id);
  if (!(await showFor(u.crew.id, pid))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const q = new URL(req.url).searchParams;
  let f: { name: string; mime: string; buf: Buffer | null } | null = null;
  if (q.get("hs")) {
    const d = await prisma.hSDocument.findFirst({ where: { id: Number(q.get("hs")), productionId: pid, crewSign: true }, select: { name: true, mime: true, data: true, fileKey: true } });
    if (d) f = { name: d.name, mime: d.mime, buf: await loadFile(d.fileKey, d.data) };
  } else if (q.get("venueDoc")) {
    const id = Number(q.get("venueDoc"));
    const chosen = Number.isInteger(id) ? await prisma.showCrewVenueDoc.findUnique({ where: { productionId_venueDocumentId: { productionId: pid, venueDocumentId: id } }, select: { id: true } }) : null;
    const d = chosen ? await prisma.venueDocument.findUnique({ where: { id }, select: { name: true, mime: true, file: true, fileKey: true } }) : null;
    if (d) f = { name: d.name, mime: d.mime, buf: await loadFile(d.fileKey, d.file) };
  }
  if (!f?.buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(f.buf), { headers: fileHeaders(f.mime, f.name) });
}
