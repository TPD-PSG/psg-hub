// Crew app (stage 4b part 3, 7 Dec 2026): one of their own self-bills, as the PDF prints it.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { selfBillDoc } from "@/lib/selfBills";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const d = await selfBillDoc(Number((await params).id), u.crew.id);
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
