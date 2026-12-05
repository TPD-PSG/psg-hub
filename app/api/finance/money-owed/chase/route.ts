// Money owed: the chase log for one unpaid invoice or fee stage ("inv:<id>" | "fee:<id>"). Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { parseOwedKey } from "@/lib/moneyOwed";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const k = parseOwedKey(req.nextUrl.searchParams.get("key"));
  if (!k) return NextResponse.json({ error: "Which invoice?" }, { status: 400 });
  const chases = await prisma.moneyChase.findMany({
    where: { key: `${k.kind}:${k.id}` }, orderBy: { at: "desc" },
    select: { id: true, kind: true, text: true, emailedTo: true, at: true, by: { select: { name: true } } },
  });
  return NextResponse.json({ chases });
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const k = parseOwedKey(b.key);
  if (!k) return NextResponse.json({ error: "Which invoice?" }, { status: 400 });
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Write what happened, e.g. \"Rang them, paying Friday\"" }, { status: 400 });
  const exists = k.kind === "inv" ? await prisma.companyInvoice.count({ where: { id: k.id, type: "sales" } }) : await prisma.feeStage.count({ where: { id: k.id } });
  if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const chase = await prisma.moneyChase.create({ data: { key: `${k.kind}:${k.id}`, kind: "note", text: text.slice(0, 2000), byId: who.userId } });
  return NextResponse.json({ chase }, { status: 201 });
}
