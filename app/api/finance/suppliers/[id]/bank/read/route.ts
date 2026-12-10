// Read a supplier's bank details off their invoice (10 Dec 2026), Finance only. POST with a file (PDF or
// photo) to read that one; with no file it reads their latest purchase invoice that has a file on it.
// Only fills the form: nothing is saved until Finance checks the numbers and presses Save.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { prisma } from "@/lib/prisma";
import { loadBase64 } from "@/lib/storage";
import { extractJson, pdfBlock, nullable, objectSchema } from "@/lib/claude";
import { tidyBankRead, type BankRead } from "@/lib/bankFromInvoice";
import { fmtDate } from "@/lib/format";

type Ctx = { params: Promise<{ id: string }> };
const IMAGE = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;

export async function POST(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Unknown supplier" }, { status: 404 });

  let data: string | null = null, mime = "", from = "";
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (file && typeof file !== "string") {
    if (file.size > 15 * 1024 * 1024) return NextResponse.json({ error: "That file is too big (15 MB at most)" }, { status: 400 });
    data = Buffer.from(await file.arrayBuffer()).toString("base64"); mime = file.type; from = file.name || "the file you chose";
  } else {
    // Their latest purchase invoice with a file: one typed in with its PDF, or one filed from an email
    const inv = await prisma.companyInvoice.findFirst({
      where: { supplierId: id, type: "purchase", OR: [{ fileKey: { not: null } }, { fileData: { not: null } }, { emailedInvoice: { isNot: null } }] },
      orderBy: [{ issueDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      select: { reference: true, issueDate: true, createdAt: true, fileKey: true, fileData: true, fileMime: true, emailedInvoice: { select: { fileKey: true, file: true, mime: true } } },
    });
    if (!inv) return NextResponse.json({ error: "There's no invoice from them with a file on it yet. Choose a PDF or photo of one instead." }, { status: 404 });
    if (inv.fileKey || inv.fileData) { data = await loadBase64(inv.fileKey, inv.fileData); mime = inv.fileMime ?? ""; }
    if (!data && inv.emailedInvoice) { data = await loadBase64(inv.emailedInvoice.fileKey, inv.emailedInvoice.file || null); mime = inv.emailedInvoice.mime; }
    from = `invoice ${inv.reference ?? ""} of ${fmtDate(inv.issueDate ?? inv.createdAt)}`.replace(/\s+/g, " ");
  }
  if (!data) return NextResponse.json({ error: "Couldn't open that invoice's file" }, { status: 404 });
  const isPdf = mime === "application/pdf";
  if (!isPdf && !(IMAGE as readonly string[]).includes(mime)) return NextResponse.json({ error: "Only a PDF or a photo (JPEG, PNG) can be read" }, { status: 400 });

  try {
    const raw = await extractJson<Partial<BankRead>>({
      feature: "supplier-bank",
      model: "claude-haiku-5-5",
      maxTokens: 1000,
      content: [
        isPdf ? pdfBlock(data) : { type: "image" as const, source: { type: "base64" as const, media_type: mime as (typeof IMAGE)[number], data } },
        { type: "text", text: `This is an invoice sent to us. Find the bank details the supplier asks to be paid into, copied exactly as printed. Use null for anything not printed on it; never guess or work anything out.
- accountName: the name on the bank account (the "account name" or "payee"), not the bank's name
- sortCode: the UK sort code
- accountNumber: the UK account number
- iban: the IBAN, only if one is printed` },
      ],
      schema: objectSchema({ accountName: nullable("string"), sortCode: nullable("string"), accountNumber: nullable("string"), iban: nullable("string") }),
    });
    const read = tidyBankRead(raw);
    if (!read.sortCode && !read.accountNumber) return NextResponse.json({ error: `No UK bank details found on ${from}${read.iban ? ` (it shows an IBAN, ${read.iban}, which a UK Wise file can't use)` : ""}.` }, { status: 422 });
    return NextResponse.json({ read, from });
  } catch (err) {
    console.error("Bank details read failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't read that invoice. Type the details in instead." }, { status: 502 });
  }
}
