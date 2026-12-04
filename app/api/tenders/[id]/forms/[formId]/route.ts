// One of a bid's forms: rename it, change its kind, or link the buyer's Word or Excel file for the
// filled-in download. Deleting it (and its fields) is for directors, BD and the bid lead.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { formFor, formsData } from "@/lib/bidForms";
import { isFormKind } from "@/lib/bidFormsCore";

type P = { params: Promise<{ id: string; formId: string }> };

export async function PATCH(req: NextRequest, { params }: P) {
  const { id, formId } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await formFor(b, formId);
  if ("error" in x) return x.error;
  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if ("name" in body) { const n = typeof body.name === "string" ? body.name.trim().slice(0, 200) : ""; if (!n) return NextResponse.json({ error: "Give the form a name" }, { status: 400 }); data.name = n; }
  if ("kind" in body) { if (!isFormKind(body.kind)) return NextResponse.json({ error: "Pick what kind of form it is" }, { status: 400 }); data.kind = body.kind; }
  if ("documentId" in body) {
    const d = body.documentId === null || body.documentId === "" ? null : Number(body.documentId);
    if (d !== null && !(await prisma.buyerDocument.count({ where: { id: d, tenderId: b.tender.id } }))) return NextResponse.json({ error: "Pick one of this bid's documents" }, { status: 400 });
    data.documentId = d;
  }
  await prisma.bidForm.update({ where: { id: x.form.id }, data });
  return NextResponse.json(await formsData(b));
}

export async function DELETE(_: NextRequest, { params }: P) {
  const { id, formId } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await formFor(b, formId);
  if ("error" in x) return x.error;
  if (!b.canApprove) return NextResponse.json({ error: "Directors, BD and the bid lead delete forms" }, { status: 403 });
  await prisma.bidForm.delete({ where: { id: x.form.id } });
  return NextResponse.json(await formsData(b));
}
