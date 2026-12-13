// Finance › Projections (14 Dec 2026): rolling 12 months. GET ?entityId=<id> or ?entityId=all (the whole group).
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { rollingFor } from "@/lib/projectionsRolling";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const raw = req.nextUrl.searchParams.get("entityId");
  const id = raw === "all" ? "all" : Number(raw);
  if (id !== "all" && (!Number.isInteger(id) || id <= 0)) return NextResponse.json({ error: "Choose a company" }, { status: 400 });
  return NextResponse.json(await rollingFor(id));
}
