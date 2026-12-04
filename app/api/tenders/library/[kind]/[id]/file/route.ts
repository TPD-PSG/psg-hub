// Files in the library: POST adds a photo or document to a case study or sets a CV's file; GET downloads a CV.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, removeFile } from "@/lib/storage";
import { addCasePhoto, library, libraryViewer, setCvFile } from "@/lib/tenderLibrary";

export async function POST(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  const { kind, id: raw } = await params;
  const id = Number(raw);
  const exists = !Number.isInteger(id) ? 0 : kind === "cases" ? await prisma.caseStudy.count({ where: { id } }) : kind === "cvs" ? await prisma.bidCv.count({ where: { id } }) : 0;
  if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  if (kind === "cases") {
    const r = await addCasePhoto(id, file);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  } else {
    const r = await setCvFile(id, file);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    if (r.oldKey) await removeFile(r.oldKey);
  }
  return NextResponse.json(await library(), { status: 201 });
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  const { kind, id: raw } = await params;
  const cv = kind === "cvs" && Number.isInteger(Number(raw)) ? await prisma.bidCv.findUnique({ where: { id: Number(raw) }, select: { fileName: true, fileMime: true, fileKey: true, fileData: true } }) : null;
  if (!cv?.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(cv.fileKey, cv.fileData);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(cv.fileMime, cv.fileName, { "Cache-Control": "private, no-store" }) });
}
