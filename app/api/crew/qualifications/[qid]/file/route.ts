// Replacing TeamTrack, stage 1a: open the scanned copy of a qualification (anyone who can see the crew directory).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { crewUser } from "@/lib/crewPeople";

export async function GET(_: NextRequest, { params }: { params: Promise<{ qid: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const id = Number((await params).qid);
  const q = Number.isInteger(id) ? await prisma.crewQualification.findUnique({ where: { id }, select: { fileName: true, mime: true, fileKey: true, data: true } }) : null;
  if (!q?.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(q.fileKey, q.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(q.mime ?? "application/octet-stream", q.fileName, { "Cache-Control": "private, no-store" }) });
}
