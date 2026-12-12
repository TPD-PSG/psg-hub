// Jobs to pick from when adding a crew expense by hand (12 Dec 2026): crew jobs and hires from the
// last six months on (not cancelled), and shows with a job number that aren't archived.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireExpenseChecker } from "@/lib/crewExpenseStaff";
import { projectNumberOf } from "@/lib/crewExpensesCore";

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function GET() {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const since = new Date(Date.now() - 183 * 86_400_000);
  const [hires, shows] = await Promise.all([
    prisma.rentalHire.findMany({
      where: { status: { in: ["confirmed", "out", "returned"] }, returnDate: { gte: since } },
      orderBy: { outDate: "desc" }, take: 300,
      select: { id: true, number: true, title: true, kind: true, flexNumber: true, clientName: true, outDate: true, returnDate: true },
    }),
    prisma.production.findMany({
      where: { archived: false, job: { isNot: null } }, orderBy: { name: "asc" }, take: 300,
      select: { id: true, name: true, job: { select: { number: true } } },
    }),
  ]);
  return NextResponse.json({
    hires: hires.map(h => ({
      id: h.id, project: projectNumberOf({ hire: h }),
      label: `${h.title}${h.clientName ? ` · ${h.clientName}` : ""} · ${day(h.outDate)}${day(h.returnDate) !== day(h.outDate) ? ` to ${day(h.returnDate)}` : ""}`,
      crew: h.kind === "crew",
    })),
    shows: shows.filter(p => p.job?.number).map(p => ({ id: p.id, project: p.job!.number, label: p.name })),
  });
}
