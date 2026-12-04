// A saved proposal PDF: download it (anyone on the bid) or delete it (directors, BD and the bid
// lead; the page confirms first).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { loadFile, removeFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { proposalData } from "@/lib/proposal";

async function find(p: Promise<{ id: string; vid: string }>) {
  const { id, vid } = await p;
  const b = await bidFor(id);
  if ("error" in b) return b;
  const n = Number(vid);
  const v = Number.isInteger(n) ? await prisma.proposalVersion.findFirst({ where: { id: n, tenderId: b.tender.id } }) : null;
  if (!v) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { b, v };
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; vid: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  const buf = await loadFile(x.v.fileKey, x.v.data);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders("application/pdf", x.v.name, { "Cache-Control": "private, no-store" }) });
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string; vid: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  if (!x.b.canApprove) return NextResponse.json({ error: "Only directors, BD or the bid lead can delete a saved proposal" }, { status: 403 });
  await prisma.proposalVersion.delete({ where: { id: x.v.id } });
  if (x.v.fileKey) await removeFile(x.v.fileKey).catch(() => {});
  return NextResponse.json(await proposalData(x.b));
}
