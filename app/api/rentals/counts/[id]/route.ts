// One stock count. GET: what should be there, what's been found and what's odd.
// PATCH { action }: "finish" (counting → review, anyone), "reopen" (review → counting),
// "cancel" (a lead or whoever started it), "close" with { decisions: { [unitId]: "lost" | "left" } } (a lead).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { countView, closeCount, isRentalsLead } from "@/lib/rentalStock";

const load = async (id: string) => prisma.rentalCount.findUnique({ where: { id: parseInt(id) || 0 } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) return notFound();
  const a = await staffForEntity(c.entityId);
  if ("error" in a) return a.error;
  return NextResponse.json({ ...(await countView(c.id)), isLead: await isRentalsLead(a.user.userId, a.user.role, c.entityId) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) return notFound();
  const a = await staffForEntity(c.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const lead = await isRentalsLead(a.user.userId, a.user.role, c.entityId);
  const set = (status: string) => prisma.rentalCount.update({ where: { id: c.id }, data: { status } });
  switch (b.action) {
    case "finish":
      if (c.status !== "counting") return bad("This count isn't being counted");
      await set("review"); break;
    case "reopen":
      if (c.status !== "review") return bad("Only a count waiting for review can go back to counting");
      await set("counting"); break;
    case "cancel":
      if (!["counting", "review"].includes(c.status)) return bad("This count is already closed");
      if (!lead && c.startedById !== a.user.userId) return NextResponse.json({ error: "Only a lead or whoever started it can cancel a count" }, { status: 403 });
      await set("cancelled"); break;
    case "close": {
      if (c.status !== "review") return bad("Finish counting first");
      if (!lead) return NextResponse.json({ error: "A lead closes the count and decides what's lost" }, { status: 403 });
      const r = await closeCount(c.id, a.user.userId, b.decisions && typeof b.decisions === "object" ? b.decisions : {});
      if (!r.ok) return NextResponse.json({ error: r.message }, { status: r.status });
      break;
    }
    default: return bad("Finish, reopen, cancel or close");
  }
  return NextResponse.json({ ...(await countView(c.id)), isLead: lead });
}
