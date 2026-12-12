import { readPostcode } from "@/lib/crewExpensesCore";
import { closeCrewLogin } from "@/lib/endSessions";
import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { typeFields } from "@/lib/crewCore";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)

export async function GET(_: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const member = await prisma.crew.findUnique({
    where: { id: Number(id) },
    omit: { insuranceData: true, detailsToken: true }, // the certificate copy's file, and the private details link (8 Dec 2026)
    include: { productions: { include: { production: true } } },
  });
  if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(member);
}

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank", discipline: "The department can't be blank" });
  if (blank) return blank;
  const types = typeFields(body, false);
  if ("error" in types) return NextResponse.json({ error: types.error }, { status: 400 });
  const member = await prisma.crew.update({
    where: { id: Number(id) },
    data: {
      name:                body.name,
      discipline:          body.discipline,
      phone:               body.phone || null,
      email:               body.email || null,
      company:             body.company || null,
      ...("homePostcode" in body ? { homePostcode: (() => { const pc = readPostcode(body.homePostcode); return pc === null ? String(body.homePostcode).toUpperCase().trim().slice(0, 10) : pc || null; })() } : {}),
      ...types,
      insuranceProvider:   body.insuranceProvider || null,
      insurancePolicyNo:   body.insurancePolicyNo || null,
      insuranceExpiry:     (toDate(body.insuranceExpiry) ?? null),
      insuranceCoverType:  body.insuranceCoverType || null,
      notes:               body.notes || null,
    },
  });
  return NextResponse.json(member);
}

export async function DELETE(_: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  // Their crew app login closes with them (13 Dec 2026, round 5 audit)
  const was = await prisma.crew.findUnique({ where: { id: Number(id) }, select: { userId: true } });
  await prisma.crew.delete({ where: { id: Number(id) } });
  await closeCrewLogin(was?.userId ?? null).catch(() => {});
  return NextResponse.json({ ok: true });
}
