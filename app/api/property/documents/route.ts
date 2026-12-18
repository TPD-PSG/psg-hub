import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { propertyIdOf } from "@/lib/propertyId";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)


export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const PROPERTY_ID = await propertyIdOf(body.propertyId); // which property (18 Dec 2026: more than one)
  if (!PROPERTY_ID) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });
  const bad = missing(body, { name: "Give the document a name" });
  if (bad) return bad;
  const item = await prisma.propertyDocument.create({
    data: {
      propertyId: PROPERTY_ID,
      name: body.name,
      type: body.type || "other",
      expiryDate: (toDate(body.expiryDate) ?? null),
      fileUrl: body.fileUrl || null,
      notes: body.notes || null,
    },
  });
  return NextResponse.json(item, { status: 201 });
}
