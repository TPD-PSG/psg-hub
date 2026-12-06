// An award entry as a PDF (stage 3d-3), to keep and to copy from when entering on the organiser's site.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { readEntry } from "@/lib/marketingAwardsCore";
import { buildAwardPdf } from "@/lib/marketingPackPdf";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const a = await prisma.marketingAward.findUnique({ where: { id: Number((await params).id) || 0 }, include: { brand: { select: { name: true, color: true } }, approvedBy: { select: { name: true } } } });
  if (!a || !(await seesBrand(m, a.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const answers = readEntry(a.entry);
  if (!answers.length) return NextResponse.json({ error: "There's no entry yet" }, { status: 409 });
  const bytes = Buffer.from(buildAwardPdf({ brand: a.brand.name, color: a.brand.color, award: a.name, category: a.category, organiser: a.organiser, deadline: a.deadline, answers, approvedBy: a.status === "drafting" ? null : a.approvedBy?.name ?? null }).output("arraybuffer"));
  const name = `${a.brand.name} - ${a.name}${a.category ? ` - ${a.category}` : ""}.pdf`.replace(/[^\w .()&-]+/g, "");
  return new NextResponse(bytes, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"` } });
}
