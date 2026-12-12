// A receipt or other paperwork on a Wise line (13 Dec 2026): POST a file (Finance editors), GET it back
// (Finance staff).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadFile, saveFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";

export const dynamic = "force-dynamic";
const OK = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp", "image/heic"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const line = Number.isInteger(id) && id > 0 ? await prisma.bankLine.findUnique({ where: { id }, select: { id: true } }) : null;
  if (!line) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  if (!OK.includes(file.type)) return NextResponse.json({ error: "A PDF or a photo, please" }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return NextResponse.json({ error: "That's over 20 MB" }, { status: 400 });
  const stored = await saveFile("bank-receipts", file.name, await file.arrayBuffer(), file.type);
  await prisma.bankLine.update({ where: { id }, data: { receiptName: file.name.slice(0, 200), receiptMime: file.type, receiptFile: stored.base64 ?? "", receiptKey: stored.key } });
  return NextResponse.json({ ok: true });
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const l = Number.isInteger(id) && id > 0 ? await prisma.bankLine.findUnique({ where: { id }, select: { receiptName: true, receiptMime: true, receiptFile: true, receiptKey: true } }) : null;
  if (!l?.receiptName) return NextResponse.json({ error: "No receipt" }, { status: 404 });
  const buf = await loadFile(l.receiptKey, l.receiptFile);
  if (!buf) return NextResponse.json({ error: "The file couldn't be found" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { ...fileHeaders(l.receiptMime || "application/octet-stream", l.receiptName, { "Cache-Control": "private, max-age=3600" }) } });
}
