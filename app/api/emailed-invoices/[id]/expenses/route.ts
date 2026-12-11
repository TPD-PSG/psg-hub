// Emailed invoices (11 Dec 2026): read the expense lines on a freelancer's invoice that came in before
// they were read automatically. Filing it then sends them to Crew expenses. Finance (not view only).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { readInvoiceExpenses } from "@/lib/invoiceMatch";
import { ClaudeOutputError } from "@/lib/claude";
import { cleanLines } from "@/lib/invoiceExpensesCore";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const inv = Number.isInteger(id) ? await prisma.emailedInvoice.findUnique({ where: { id }, select: { id: true, status: true, mime: true, file: true, fileKey: true } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status !== "waiting") return NextResponse.json({ error: "It's already been dealt with" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Reading isn't set up" }, { status: 503 });
  const buf = await loadFile(inv.fileKey, inv.file);
  if (!buf) return NextResponse.json({ error: "The file is missing" }, { status: 404 });
  let raw: unknown;
  try { raw = await readInvoiceExpenses({ base64: buf.toString("base64"), mime: inv.mime }); }
  catch (e) { return NextResponse.json({ error: e instanceof ClaudeOutputError ? e.message : "Couldn't read it. Try again." }, { status: 502 }); }
  const lines = cleanLines(raw);
  await prisma.emailedInvoice.update({ where: { id: inv.id }, data: { expenseLines: JSON.stringify(lines) } });
  return NextResponse.json({ lines });
}
