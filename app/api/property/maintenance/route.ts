import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { propertyIdOf } from "@/lib/propertyId";
import { money } from "@/lib/parse";


export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const PROPERTY_ID = await propertyIdOf(body.propertyId); // which property (18 Dec 2026: more than one)
  if (!PROPERTY_ID) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });
  const bad = missing(body, { title: "Give the job a title" });
  if (bad) return bad;
  const item = await prisma.propertyMaintenance.create({
    data: {
      propertyId: PROPERTY_ID,
      title: body.title,
      description: body.description || null,
      status: body.status || "reported",
      priority: body.priority || "normal",
      contractor: body.contractor || null,
      cost: money(body.cost),
      notes: body.notes || null,
    },
  });
  return NextResponse.json(item, { status: 201 });
}
