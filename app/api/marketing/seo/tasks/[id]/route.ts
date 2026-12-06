// One SEO to-do (stage 2b): PUT { status: "done" | "dismissed" | "open" }. A dismissed suggestion
// isn't suggested again.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const t = await prisma.marketingSeoTask.findUnique({ where: { id: Number((await ctx.params).id) || 0 }, select: { id: true, brandId: true } });
  if (!t || !(await seesBrand(m, t.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { status?: unknown };
  if (!["done", "dismissed", "open"].includes(String(body.status))) return NextResponse.json({ error: "Done, dismissed or open?" }, { status: 400 });
  return NextResponse.json(await prisma.marketingSeoTask.update({ where: { id: t.id }, data: { status: String(body.status), doneAt: body.status === "open" ? null : new Date(), doneById: body.status === "open" ? null : m.userId } }));
}
