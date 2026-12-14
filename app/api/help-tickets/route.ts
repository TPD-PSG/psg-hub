import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { alertNewTicket } from "@/lib/adminAlerts";
import { REPLY_TARGET_HOURS } from "@/lib/helpdeskCore";

export const dynamic = "force-dynamic";

const include = {
  createdByUser: { select: { id: true, name: true } },
  assignedToUser: { select: { id: true, name: true } },
};

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = (session.user as { role?: string }).role;
  const userId = Number((session.user as { id?: string }).id);
  const { searchParams } = new URL(req.url);
  const all = searchParams.get("all") === "1" && role === "admin";

  const tickets = await prisma.helpTicket.findMany({
    where: all ? undefined : { createdByUserId: userId },
    include,
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(tickets);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = Number((session.user as { id?: string }).id);
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { title: "Give the ticket a title" });
  if (bad) return bad;

  const ticket = await prisma.helpTicket.create({
    data: {
      title: body.title,
      description: body.description || null,
      category: ["bug", "feature", "question", "other"].includes(body.category) ? body.category : "bug",
      priority: body.priority in REPLY_TARGET_HOURS ? body.priority : "medium",
      createdByUserId: userId,
    },
    include,
  });
  await alertNewTicket(ticket); // admins hear about it (Teams by default)
  return NextResponse.json(ticket);
}
