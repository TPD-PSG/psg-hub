import { myCompanyLimit, productionWhere } from "@/lib/companyScope";
import { readPostcode, postcodeInText } from "@/lib/crewExpensesCore";
import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { typeFields } from "@/lib/crewCore";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const crew = await prisma.crew.findMany({
    orderBy: { name: "asc" },
    omit: { insuranceData: true, detailsToken: true }, // the certificate copy's file, and the private details link (8 Dec 2026)
    include: { supplier: { select: { address: true } }, productions: { where: productionWhere(await myCompanyLimit()), include: { production: true } } }, // only bookings on shows of companies they can see
  });
  // Crew app: who has been invited and not set up yet (link still open), for the list (11 Dec 2026)
  const invites = await prisma.userInvite.findMany({ where: { crewId: { in: crew.filter(c => !c.userId).map(c => c.id) }, usedAt: null, expiresAt: { gt: new Date() } }, select: { crewId: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  const invited = new Map(invites.map(i => [i.crewId, i.createdAt.toISOString()]));
  // Only the postcode from the supplier card's address, not the address itself (11 Dec 2026)
  return NextResponse.json(crew.map(({ supplier, ...c }) => ({ ...c, supplierPostcode: postcodeInText(supplier?.address), appInvitedAt: c.userId ? null : invited.get(c.id) ?? null })));
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { name: "Add their name", discipline: "Pick their department" });
  if (bad) return bad;
  const types = typeFields(body, true);
  if ("error" in types) return NextResponse.json({ error: types.error }, { status: 400 });
  const member = await prisma.crew.create({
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
  return NextResponse.json(member, { status: 201 });
}
