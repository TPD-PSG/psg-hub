// Start a hire. It starts as a quote (pencilled: shown on availability, holds nothing).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { hireFields, HIRE_INCLUDE, hireOut, writeContents } from "@/lib/rentalHires";
import { nextHireNumber, hireNumberPrefix } from "@/lib/rentals";
import { crewNumbersUsed } from "@/lib/crewNumbers";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const f = await hireFields({ ...b, status: "quote" }, s.space.id, true);
  if ("error" in f) return bad(f.error!);
  const year = f.outDate.getUTCFullYear();
  const kind = (f.data as { kind?: string }).kind; // a crew-only quote is CR-, sharing its run with crew bookings
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = kind === "crew" ? await crewNumbersUsed(year) : (await prisma.rentalHire.findMany({ where: { number: { startsWith: hireNumberPrefix(year) } }, select: { number: true } })).map(h => h.number);
    try {
      const hire = await prisma.rentalHire.create({
        data: { ...(f.data as { title: string; outDate: Date; returnDate: Date }), entityId: s.space.id, number: nextHireNumber(year, existing, kind), createdById: s.user.userId },
        select: { id: true },
      });
      await writeContents(hire.id, f); // sections first, then the kit and charges in them
      return NextResponse.json(await hireOut((await prisma.rentalHire.findUnique({ where: { id: hire.id }, include: HIRE_INCLUDE }))!), { status: 201 });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // number taken at the same moment: try the next
    }
  }
  return bad("Couldn't number the hire; try again", 409);
}
