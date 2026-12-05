// Invoice matching (Dec 2026): read an invoice and suggest where it goes in the budgets.
// With productionId: that show's budget (its Budget tab). Without: every live show you can see (Finance).
// Nothing is saved here; Attach files it.
import { NextRequest, NextResponse } from "next/server";
import { ClaudeOutputError } from "@/lib/claude";
import { INVOICE_MAX_BYTES, INVOICE_MIME, loadLines, matchScope, readInvoice } from "@/lib/invoiceMatch";
import { findDuplicate, rankMatches, type InvoiceFacts } from "@/lib/invoiceMatchCore";

export const maxDuration = 60;

const NO_FACTS: InvoiceFacts = { supplier: null, invoiceNumber: null, poNumber: null, issueDate: null, dueDate: null, net: null, vat: null, gross: null, summary: null, showName: null };

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Choose an invoice to upload" }, { status: 400 });
  const rawPid = form.get("productionId");
  const productionId = rawPid ? Number(rawPid) : null;
  if (productionId != null && !Number.isInteger(productionId)) return NextResponse.json({ error: "Invalid production" }, { status: 400 });
  const scope = await matchScope(productionId);
  if ("error" in scope) return scope.error;

  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an invoice to upload" }, { status: 400 });
  if (!INVOICE_MIME.includes(file.type)) return NextResponse.json({ error: "Upload the invoice as a PDF or a photo" }, { status: 400 });
  if (file.size > INVOICE_MAX_BYTES) return NextResponse.json({ error: "That file is too large (20 MB at most)" }, { status: 400 });

  const lines = await loadLines(scope.productionIds);
  if (!lines.length) return NextResponse.json({ error: productionId ? "This show has no budget lines yet" : "None of your live shows has a budget yet" }, { status: 400 });

  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const { facts, picks } = await readInvoice({ base64, mime: file.type }, lines);
    return NextResponse.json({ facts, suggestions: rankMatches(facts, lines, picks), duplicate: findDuplicate(facts, lines), lines });
  } catch (err) {
    // Reading failed: the person can still file it by hand against the same lines
    console.error("[invoice-match]", err instanceof Error ? err.message : err);
    return NextResponse.json({
      facts: NO_FACTS, suggestions: [], duplicate: null, lines,
      readError: err instanceof ClaudeOutputError ? err.message : "Couldn't read this invoice. Fill in the details and pick the line yourself.",
    });
  }
}
