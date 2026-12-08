import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { saveFile } from "@/lib/storage";
import { DOC_KINDS } from "@/lib/venueDirectoryCore";

const ALLOWED_MIME = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/jpeg", "image/png", "image/gif", "image/webp",
];
const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const docs = await prisma.venueDocument.findMany({
    where: { venueId: Number(id) },
    select: { id: true, name: true, mime: true, kind: true, createdAt: true, sourceItemId: true, sourceFolder: true, sourceUrl: true, aiReadAt: true, aiResult: true, aiError: true },
    orderBy: [{ sourceItemId: "asc" }, { createdAt: "asc" }],
  });
  return NextResponse.json(docs);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const formData = await req.formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 });
  const file = formData.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (!ALLOWED_MIME.includes(file.type)) return NextResponse.json({ error: "Invalid file type" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File too large (max 20 MB)" }, { status: 400 });

  const stored = await saveFile("venue-documents", file.name, await file.arrayBuffer(), file.type);

  const doc = await prisma.venueDocument.create({
    data: { venueId: Number(id), name: file.name, mime: file.type, file: stored.base64 ?? "", fileKey: stored.key },
    select: { id: true, name: true, mime: true, kind: true, createdAt: true },
  });

  return NextResponse.json(doc);
}

/** Say what a file is (ground plan, section, dressing room plan, get-in photo): { docId, kind }. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const venueId = Number((await params).id);
  const body = await req.json().catch(() => ({})) as { docId?: unknown; kind?: unknown };
  if (typeof body.kind !== "string" || !DOC_KINDS.some(([k]) => k === body.kind)) return NextResponse.json({ error: "Choose what the file is" }, { status: 400 });
  const done = await prisma.venueDocument.updateMany({ where: { id: Number(body.docId), venueId }, data: { kind: body.kind } });
  if (!done.count) return NextResponse.json({ error: "File not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
