// Find a crew member by name (?q=), to add an expense for them (stage 2, 6 Dec 2026). Names only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireExpenseChecker } from "@/lib/crewExpenseStaff";

export async function GET(req: Request) {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const url = new URL(req.url);
  // ?id= one person (opened from an emailed invoice)
  const id = Number(url.searchParams.get("id"));
  if (url.searchParams.has("id")) return NextResponse.json(Number.isInteger(id) ? await prisma.crew.findMany({ where: { id }, select: { id: true, name: true, discipline: true } }) : []);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json([]);
  const crew = await prisma.crew.findMany({ where: { name: { contains: q } }, select: { id: true, name: true, discipline: true }, orderBy: { name: "asc" }, take: 15 });
  return NextResponse.json(crew);
}
