// Emailed invoices: the invoice itself (PDF or photo), shown in the page. Finance only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { requireFinanceStaff } from "@/lib/emailedInvoices";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const inv = await prisma.emailedInvoice.findUnique({ where: { id }, select: { name: true, mime: true, file: true, fileKey: true } });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const buf = await loadFile(inv.fileKey, inv.file);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(inv.mime, inv.name) });
}
