// Is a client over their credit limit? (13 Dec 2026) For the warning on quotes. PSG staff see yes or no;
// Finance also see the limit and what they owe.
import { NextResponse } from "next/server";
import { clientStaff } from "@/lib/clientAccess";
import { creditStatus } from "@/lib/clientPage";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const s = await creditStatus(id);
  if (!s) return NextResponse.json({ limit: false, over: false });
  return NextResponse.json(a.finance ? { limit: true, over: s.over, creditLimit: s.limit, owed: s.owed } : { limit: true, over: s.over });
}
