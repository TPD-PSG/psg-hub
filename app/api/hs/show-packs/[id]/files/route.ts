// Group H&S stage 7 part 2: an outside H&S consultant's RAMS for the show, uploaded instead of writing
// the pack in the Hub. GET ?fileId= opens one; POST (form: file) adds one; DELETE ?fileId= removes one.
// Adding or removing a file takes the pack's sign-off off, as any other change does.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { resetPackSignoff } from "@/lib/hsShow";
import { ramsFileProblem } from "@/lib/hsShowCore";
import { loadPack } from "../../load";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const f = await prisma.hsPackFile.findFirst({ where: { id: Number(new URL(req.url).searchParams.get("fileId")) || 0, packId: r.pack.id } });
  const bytes = f ? await loadFile(f.fileKey, f.data).catch(() => null) : null;
  if (!f || !bytes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: fileHeaders(f.mime, f.name, { "Cache-Control": "private, no-store" }) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  if (!r.pack.consultant) return NextResponse.json({ error: "Name the outside H&S consultant first (in Sign-off)" }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose the consultant's RAMS file" }, { status: 400 });
  const bad = ramsFileProblem(file);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  if (await prisma.hsPackFile.count({ where: { packId: r.pack.id } }) >= 30) return NextResponse.json({ error: "That's 30 files already: remove an old one first" }, { status: 400 });
  const stored = await saveFile("hs-consultant-rams", file.name || "rams.pdf", await file.arrayBuffer(), file.type);
  const f = await prisma.hsPackFile.create({ data: { packId: r.pack.id, name: (file.name || "Consultant RAMS").slice(0, 200), mime: file.type, size: file.size, fileKey: stored.key, data: stored.base64 ?? "", uploadedById: r.me.userId, uploadedName: r.me.name || null } });
  await resetPackSignoff(r.pack.id);
  return NextResponse.json({ id: f.id }, { status: 201 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const f = await prisma.hsPackFile.findFirst({ where: { id: Number(new URL(req.url).searchParams.get("fileId")) || 0, packId: r.pack.id } });
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.hsPackFile.delete({ where: { id: f.id } });
  await removeFile(f.fileKey).catch(() => {});
  await resetPackSignoff(r.pack.id);
  return NextResponse.json({ ok: true });
}
