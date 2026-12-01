// Add a technical drawing or reference to a piece (anyone working on the build): PDFs and images.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { workerForPart, piecesView } from "@/lib/pieceServer";

const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await workerForPart(Number((await params).id));
  if ("error" in o) return o.error;
  const form = await req.formData().catch(() => null);
  const kind = form?.get("kind") === "reference" ? "reference" : form?.get("kind") === "drawing" ? "drawing" : null;
  if (!kind) return NextResponse.json({ error: "A drawing or a reference" }, { status: 400 });
  const files = (form?.getAll("files") ?? []).filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);
  if (!files.length) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  for (const f of files) {
    if (!TYPES.includes(f.type)) return NextResponse.json({ error: "Drawings and references are PDFs or images (JPEG, PNG, WebP)" }, { status: 400 });
    if (f.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Each file must be under 25 MB" }, { status: 400 });
  }
  for (const f of files) {
    const stored = await saveFile("piece-files", f.name || "file", await f.arrayBuffer(), f.type);
    await prisma.pieceFile.create({ data: { partId: o.part.id, kind, name: (f.name || "file").slice(0, 200), mime: f.type, size: f.size, fileKey: stored.key, data: stored.base64, uploadedById: o.w.userId } });
  }
  const stage = form?.get("stage") === "scenic" ? "scenic" : "build";
  return NextResponse.json(await piecesView(o.w, stage), { status: 201 });
}
