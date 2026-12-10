// Group H&S stage 2: an earlier version's own document (staff only).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { hsStaff } from "../../../../staff";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const v = await prisma.hsPolicyVersion.findUnique({ where: { id: Number((await params).id) || 0 }, select: { fileName: true, fileMime: true, fileKey: true, fileData: true } });
  if (!v?.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(v.fileKey, v.fileData);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": v.fileMime ?? "application/octet-stream", "Content-Disposition": `inline; filename="${v.fileName.replace(/["\\\r\n]/g, "")}"` } });
}
