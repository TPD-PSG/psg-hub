// Crew app (stage 3c, 7 Dec 2026): the signed-in crew login's own earnings for a month (?month=YYYY-MM).
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myEarnings } from "@/lib/crewEarnings";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json(await myEarnings(u.crew, new URL(req.url).searchParams.get("month")));
}
