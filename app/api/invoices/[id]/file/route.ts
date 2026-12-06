// The supplier's own invoice (PDF or photo) on a purchase invoice Finance typed in (6 Dec 2026).
// Optional. GET shows it; POST (form field "file") adds or replaces it; DELETE takes it off.
// Finance staff only. An invoice filed from an email already has its file (see invoice-approvals).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadFile, removeFile, saveFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { logInvoice } from "@/lib/invoiceHistory";

const TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MAX = 15 * 1024 * 1024;

async function load(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0
    ? prisma.companyInvoice.findUnique({ where: { id: n }, select: { id: true, type: true, status: true, fileName: true, fileMime: true, fileKey: true, fileData: true, emailedInvoice: { select: { id: true } } } })
    : null;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load((await params).id);
  if (!inv || !inv.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(inv.fileKey, inv.fileData);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(inv.fileMime, inv.fileName) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load((await params).id);
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.type !== "purchase") return NextResponse.json({ error: "Only supplier invoices take a file: ours are made by the Hub" }, { status: 400 });
  if (inv.emailedInvoice) return NextResponse.json({ error: "This one came in by email, so it already has the supplier's file" }, { status: 400 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void, so it can't be changed" }, { status: 409 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose the supplier's invoice (PDF or photo)" }, { status: 400 });
  if (!TYPES.has(file.type)) return NextResponse.json({ error: "It must be a PDF or a photo (JPEG, PNG, WebP or HEIC)" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "It must be under 15 MB" }, { status: 400 });
  const name = (file.name || "invoice").replace(/[\r\n]/g, "").slice(0, 200);
  const stored = await saveFile("invoice-files", name, await file.arrayBuffer(), file.type);
  await prisma.companyInvoice.update({ where: { id: inv.id }, data: { fileName: name, fileMime: file.type, fileSize: file.size, fileKey: stored.key, fileData: stored.base64 } });
  if (inv.fileKey) await removeFile(inv.fileKey).catch(() => {});
  await logInvoice(inv.id, "file", who.userId, { detail: `${inv.fileName ? "Replaced the supplier's file with" : "Added the supplier's file"} ${name}` });
  return NextResponse.json({ ok: true, fileName: name, fileMime: file.type, fileSize: file.size }, { status: 201 });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await load((await params).id);
  if (!inv || !inv.fileName) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void, so it can't be changed" }, { status: 409 });
  await prisma.companyInvoice.update({ where: { id: inv.id }, data: { fileName: null, fileMime: null, fileSize: null, fileKey: null, fileData: null } });
  await removeFile(inv.fileKey).catch(() => {});
  await logInvoice(inv.id, "file", who.userId, { detail: `Took off the supplier's file ${inv.fileName}` });
  return NextResponse.json({ ok: true });
}
