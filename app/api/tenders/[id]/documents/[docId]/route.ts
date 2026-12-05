// One buyer document: download it (anyone on the bid), change its kind or version (anyone on the
// bid), or delete it (directors, BD and the bid lead; the page confirms first).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { removeFile } from "@/lib/storage";
import { bidData, bidFor, docBytes } from "@/lib/bid";
import { isDocKind } from "@/lib/bidCore";

async function find(p: Promise<{ id: string; docId: string }>) {
  const { id, docId } = await p;
  const b = await bidFor(id);
  if ("error" in b) return b;
  const n = Number(docId);
  const doc = Number.isInteger(n) ? await prisma.buyerDocument.findFirst({ where: { id: n, tenderId: b.tender.id } }) : null;
  if (!doc) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { b, doc };
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  const buf = await docBytes(x.doc);
  if (!buf) return NextResponse.json({ error: "File missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(x.doc.mime, x.doc.name, { "Cache-Control": "private, no-store" }) });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if ("kind" in body) { if (!isDocKind(body.kind)) return NextResponse.json({ error: "Pick a kind" }, { status: 400 }); data.kind = body.kind; }
  if ("version" in body) data.version = typeof body.version === "string" ? body.version.trim().slice(0, 40) || null : null;
  await prisma.buyerDocument.update({ where: { id: x.doc.id }, data });
  return NextResponse.json(await bidData(x.b));
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const x = await find(params);
  if ("error" in x) return x.error;
  if (!x.b.canApprove) return NextResponse.json({ error: "Directors, BD and the bid lead delete documents" }, { status: 403 });
  await prisma.buyerDocument.delete({ where: { id: x.doc.id } });
  await removeFile(x.doc.fileKey).catch(() => {});
  return NextResponse.json(await bidData(x.b));
}
