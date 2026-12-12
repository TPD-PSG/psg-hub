// Reading a supplier's statement PDF (13 Dec 2026) with the AI reader, into lines to check. Only what the
// statement states; nothing is saved. Finance (not view only), once ANTHROPIC_API_KEY is set.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { extractJson, nullable, objectSchema, pdfBlock } from "@/lib/claude";

const SCHEMA = objectSchema({
  lines: {
    type: "array",
    description: "Every transaction line on the statement, in order. Leave out balance brought forward, totals and ageing summaries.",
    items: objectSchema({
      date: nullable("string", "The line's date as YYYY-MM-DD, or null if none"),
      ref: { type: "string", description: "The invoice, credit note or payment number exactly as printed" },
      kind: { type: "string", enum: ["invoice", "credit", "payment"], description: "invoice (a charge), credit (a credit note) or payment (money received from us)" },
      amount: { type: "number", description: "The amount as a positive number, including VAT" },
    }),
  },
});

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Reading PDFs isn't switched on: upload the statement as a CSV instead" }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose the statement PDF" }, { status: 400 });
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return NextResponse.json({ error: "That isn't a PDF" }, { status: 400 });
  if (file.size > 10e6) return NextResponse.json({ error: "That PDF is over 10 MB" }, { status: 400 });
  try {
    const a = await extractJson<{ lines: { date: string | null; ref: string; kind: string; amount: number }[] }>({
      feature: "supplier-statement", model: "claude-sonnet-5-5", maxTokens: 16000,
      content: [pdfBlock(Buffer.from(await file.arrayBuffer()).toString("base64")), { type: "text", text: "This is a supplier's statement of account sent to us. List its transaction lines. Only give what the statement states: never guess or work out a number. If a line's type isn't clear, use invoice for a charge and credit for anything that reduces what we owe that isn't a payment." }],
      schema: SCHEMA,
    });
    return NextResponse.json({ lines: (a.lines ?? []).filter(l => l && l.amount > 0) });
  } catch {
    return NextResponse.json({ error: "Couldn't read that PDF: try a CSV from the supplier instead" }, { status: 502 });
  }
}
