import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { propertyIdOf } from "@/lib/propertyId";
import { money, toDate } from "@/lib/parse";


export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const PROPERTY_ID = await propertyIdOf(body.propertyId); // which property (18 Dec 2026: more than one)
  if (!PROPERTY_ID) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });
  const item = await prisma.propertyRent.upsert({
    where: { propertyId: PROPERTY_ID },
    create: {
      propertyId: PROPERTY_ID,
      amount: money(body.amount),
      frequency: body.frequency || null,
      nextPaymentDate: (toDate(body.nextPaymentDate) ?? null),
      nextReviewDate: (toDate(body.nextReviewDate) ?? null),
      landlordRef: body.landlordRef || null,
      notes: body.notes || null,
    },
    update: {
      amount: money(body.amount),
      frequency: body.frequency || null,
      nextPaymentDate: (toDate(body.nextPaymentDate) ?? null),
      nextReviewDate: (toDate(body.nextReviewDate) ?? null),
      landlordRef: body.landlordRef || null,
      notes: body.notes || null,
    },
  });
  return NextResponse.json(item);
}
