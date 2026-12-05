// A case study photo or document: view it, or remove it (the page confirms first).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile, removeFile } from "@/lib/storage";
import { library, libraryViewer } from "@/lib/tenderLibrary";

async function find(raw: string) {
  const v = await libraryViewer();
  if ("error" in v) return v;
  const id = Number(raw);
  const photo = Number.isInteger(id) ? await prisma.caseStudyPhoto.findUnique({ where: { id } }) : null;
  if (!photo) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { photo };
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const x = await find((await params).id);
  if ("error" in x) return x.error;
  const buf = await loadFile(x.photo.fileKey, x.photo.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(x.photo.mime, x.photo.name, { "Cache-Control": "private, max-age=300" }) });
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const x = await find((await params).id);
  if ("error" in x) return x.error;
  await prisma.caseStudyPhoto.delete({ where: { id: x.photo.id } });
  await removeFile(x.photo.fileKey).catch(() => {});
  return NextResponse.json(await library());
}
