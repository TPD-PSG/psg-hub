// Stage 4b part 3 (7 Dec 2026): any self-bill, as its PDF prints it, for admins and Finance.
import { NextResponse } from "next/server";
import { selfBillUser } from "@/lib/crewSelfBill";
import { selfBillDoc } from "@/lib/selfBills";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await selfBillUser();
  if ("error" in u) return u.error;
  if (!u.canSeeBills) return NextResponse.json({ error: "Self-bills are for Finance" }, { status: 403 });
  const d = await selfBillDoc(Number((await params).id));
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
