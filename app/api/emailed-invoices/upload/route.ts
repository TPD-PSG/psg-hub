// Upload invoices (10 Dec 2026): Finance adds a PDF or photo of an invoice that didn't come by email
// (handed over, posted, downloaded from a supplier's portal). It's read like an emailed one and waits on
// Emailed in to be checked and filed. POST form data: file (one or more), mailbox (finance | project | workshop).
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { saveFile, removeFile } from "@/lib/storage";
import { addInvoiceFile } from "@/lib/invoiceImport";
import { isMailbox } from "@/lib/invoiceInbox";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MAX = 20 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 });
  const mailbox = form.get("mailbox");
  if (!isMailbox(mailbox)) return NextResponse.json({ error: "Choose which list it goes on" }, { status: 400 });
  const files = form.getAll("file").filter((f): f is File => typeof f !== "string");
  if (!files.length) return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 });
  if (files.length > 10) return NextResponse.json({ error: "Upload up to 10 at a time" }, { status: 400 });
  const bad = files.find(f => !TYPES.includes(f.type) || f.size > MAX || f.size === 0);
  if (bad) return NextResponse.json({ error: `${bad.name} can't be uploaded: only PDFs and photos (JPEG, PNG) up to 20 MB` }, { status: 400 });

  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
  const ids: number[] = [];
  for (const f of files) {
    const name = (f.name || "invoice").slice(0, 200);
    const buf = Buffer.from(await f.arrayBuffer());
    const stored = await saveFile("emailed-invoices", name, buf, f.type);
    try {
      const row = await addInvoiceFile({
        mailbox, messageId: `upload-${crypto.randomUUID()}`, name, buf, mime: f.type, stored,
        subject: `Uploaded by ${me?.name ?? "Finance"}`, fromAddress: null, fromName: null, receivedAt: new Date(),
      });
      ids.push(row.id);
    } catch (e) {
      if (stored.key) await removeFile(stored.key);
      console.error("[invoice-upload]", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: `Couldn't add ${name}`, ids }, { status: 500 });
    }
  }
  return NextResponse.json({ ids }, { status: 201 });
}
