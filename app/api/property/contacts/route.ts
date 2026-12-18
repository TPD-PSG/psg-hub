import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { propertyIdOf } from "@/lib/propertyId";


export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const PROPERTY_ID = await propertyIdOf(body.propertyId); // which property (18 Dec 2026: more than one)
  if (!PROPERTY_ID) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });
  const bad = missing(body, { name: "Add the contact's name" });
  if (bad) return bad;
  const item = await prisma.propertyContact.create({
    data: { propertyId: PROPERTY_ID, name: body.name, role: body.role, phone: body.phone || null, email: body.email || null, notes: body.notes || null },
  });
  return NextResponse.json(item, { status: 201 });
}
