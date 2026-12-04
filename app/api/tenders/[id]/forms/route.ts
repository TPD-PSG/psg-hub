// A bid's forms (stage 4): anyone who can see the tender. GET the forms; POST a new one (a starter
// supplier questionnaire or form of tender, or a blank form); PATCH the company we're bidding as,
// which fills everything again from that company's profile.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bidFor } from "@/lib/bid";
import { createForm, formsData, refill } from "@/lib/bidForms";
import { STARTERS, isFormKind } from "@/lib/bidFormsCore";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  return NextResponse.json(await formsData(b));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  let id: number;
  if (typeof body.starter === "string") {
    const s = STARTERS[body.starter];
    if (!s) return NextResponse.json({ error: "Unknown starter form" }, { status: 400 });
    id = await createForm(b.tender.id, s.name, s.kind, s.fields);
  } else {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return NextResponse.json({ error: "Give the form a name" }, { status: 400 });
    id = await createForm(b.tender.id, name, isFormKind(body.kind) ? body.kind : "other", []);
  }
  return NextResponse.json({ ...(await formsData(b)), id }, { status: 201 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  if (!("bidEntityId" in body)) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  const id = body.bidEntityId === null || body.bidEntityId === "" ? null : Number(body.bidEntityId);
  if (id !== null && !(await prisma.entity.count({ where: { id, archived: false } }))) return NextResponse.json({ error: "Pick one of the group's companies" }, { status: 400 });
  await prisma.tender.update({ where: { id: b.tender.id }, data: { bidEntityId: id } });
  await refill(b.tender.id);
  return NextResponse.json(await formsData(b));
}
