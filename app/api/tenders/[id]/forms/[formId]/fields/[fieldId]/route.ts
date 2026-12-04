// One field on a form (anyone on the bid):
// - { value }: a person's answer. It's then "Filled in" and the Hub won't overwrite it;
// - { refill: true }: go back to the Hub's value;
// - label, part, hint, source, anchor: the field's details (a new source fills it again).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { fieldInput, formFor, formsData, refill } from "@/lib/bidForms";

type P = { params: Promise<{ id: string; formId: string; fieldId: string }> };

async function find(params: P["params"]) {
  const { id, formId, fieldId } = await params;
  const b = await bidFor(id);
  if ("error" in b) return { error: b.error };
  const x = await formFor(b, formId);
  if ("error" in x) return { error: x.error };
  const n = Number(fieldId);
  const field = Number.isInteger(n) ? await prisma.bidFormField.findFirst({ where: { id: n, formId: x.form.id } }) : null;
  if (!field) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { b, form: x.form, field };
}

export async function PATCH(req: NextRequest, { params }: P) {
  const x = await find(params);
  if ("error" in x) return x.error;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the change" }, { status: 400 });
  const f = fieldInput(body, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const data: Record<string, unknown> = { ...f.data };
  let typed = false;
  if ("value" in body) {
    if (typeof body.value !== "string") return NextResponse.json({ error: "Send the answer as text" }, { status: 400 });
    const v = body.value.trim().slice(0, 20000);
    typed = !!v;
    Object.assign(data, { value: v, updatedById: x.b.v.userId });
  }
  // A typed answer is the person's ("Filled in"); otherwise clearing it, asking for the Hub's value
  // or changing where it comes from fills it from the Hub again
  const newSource = "source" in f.data && f.data.source !== x.field.source;
  const resource = !typed && ("value" in body || body.refill === true || newSource);
  if (typed) data.status = "done";
  else if (resource) data.status = "needs";
  await prisma.bidFormField.update({ where: { id: x.field.id }, data });
  if (resource) await refill(x.b.tender.id, x.form.id);
  return NextResponse.json(await formsData(x.b));
}

export async function DELETE(_: NextRequest, { params }: P) {
  const x = await find(params);
  if ("error" in x) return x.error;
  await prisma.bidFormField.delete({ where: { id: x.field.id } });
  return NextResponse.json(await formsData(x.b));
}
