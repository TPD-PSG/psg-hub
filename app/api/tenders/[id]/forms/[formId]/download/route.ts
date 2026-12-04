// The buyer's Word or Excel form with our answers typed in (brief: "download a filled-in copy").
// Fields the Hub can't place are left for a person; the X-Missed header says how many.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { filledForm, formFor } from "@/lib/bidForms";
import { fileHeaders } from "@/lib/fileHeaders";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; formId: string }> }) {
  const { id, formId } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await formFor(b, formId);
  if ("error" in x) return x.error;
  const fields = await prisma.bidFormField.findMany({ where: { formId: x.form.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { label: true, value: true, anchor: true } });
  let out;
  try {
    out = await filledForm(x.form, fields);
  } catch (err) {
    console.error("[bid-form-download]", err);
    return NextResponse.json({ error: "Couldn't open the buyer's file to fill it in" }, { status: 400 });
  }
  if (!out) return NextResponse.json({ error: "Link the buyer's Word or Excel form first" }, { status: 400 });
  const name = out.name.replace(/(\.[a-z]+)$/i, " (PSG)$1");
  return new NextResponse(new Uint8Array(out.buffer), { headers: { ...fileHeaders(out.mime, name, { "Cache-Control": "private, no-store", "X-Placed": String(out.placed), "X-Missed": String(out.missed) }, { download: true }) } });
}
