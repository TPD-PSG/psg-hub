// Put existing client contacts onto a brand's newsletter list (Marketing stage 3a): soft opt-in, as
// they've bought similar services from us; every email lets them say no. Never re-adds anyone who
// unsubscribed or was erased. { brandId, clientIds: number[] | "all" }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { importClients } from "@/lib/marketingEmail";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Choose one of your brands" }, { status: 400 });
  const ids = b.clientIds === "all" ? "all" : Array.isArray(b.clientIds) ? b.clientIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];
  if (ids !== "all" && !ids.length) return NextResponse.json({ error: "Choose the clients" }, { status: 400 });
  if (ids === "all" && !m.admin) return NextResponse.json({ error: "Only admins can add every client at once" }, { status: 403 });
  return NextResponse.json(await importClients(brandId, ids, m.userId));
}
