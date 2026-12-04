// Add a field to a form (anyone on the bid). It's filled from the Hub straight away if it can be.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { fieldInput, formFor, formsData, refill } from "@/lib/bidForms";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; formId: string }> }) {
  const { id, formId } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await formFor(b, formId);
  if ("error" in x) return x.error;
  const f = fieldInput((await req.json().catch(() => ({}))) ?? {}, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const last = await prisma.bidFormField.aggregate({ where: { formId: x.form.id }, _max: { sortOrder: true } });
  await prisma.bidFormField.create({ data: { ...(f.data as { label: string }), formId: x.form.id, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  await refill(b.tender.id, x.form.id);
  return NextResponse.json(await formsData(b), { status: 201 });
}
