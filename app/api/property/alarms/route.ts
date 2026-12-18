import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { propertyIdOf } from "@/lib/propertyId";


export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Alarm records hold the alarm codes: admins only (28 Nov 2026)
  if ((session.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Only admins can change alarm records" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const PROPERTY_ID = await propertyIdOf(body.propertyId); // which property (18 Dec 2026: more than one)
  if (!PROPERTY_ID) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });
  const bad = missing(body, { name: "Add the alarm's name" });
  if (bad) return bad;
  const item = await prisma.propertyAlarm.create({
    data: {
      propertyId: PROPERTY_ID,
      name: body.name,
      code: body.code || null,
      zones: body.zones || null,
      monitoringCo: body.monitoringCo || null,
      monitoringPhone: body.monitoringPhone || null,
      keyholders: body.keyholders || null,
      notes: body.notes || null,
    },
  });
  return NextResponse.json(item, { status: 201 });
}
