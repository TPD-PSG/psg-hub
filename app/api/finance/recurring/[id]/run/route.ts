// "Make one now" (13 Dec 2026): an extra draft today from a repeating invoice. Its schedule doesn't change.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { makeRecurringDraft } from "@/lib/recurringInvoices";
import { londonToday } from "@/lib/today";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const made = Number.isInteger(id) && id > 0 ? await makeRecurringDraft(id, new Date(`${londonToday()}T00:00:00Z`), who.userId) : null;
  if (!made) return NextResponse.json({ error: "Couldn't make it: check it has a client and lines" }, { status: 400 });
  return NextResponse.json({ invoiceId: made }, { status: 201 });
}
