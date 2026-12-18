// "Email me a test" (18 Dec 2026, Toby): the first supplier's remittance on a run, PDF and signature as a supplier
// gets it, sent only to the signed-in member of staff with TEST in the subject. Nothing is marked sent.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadRun } from "@/lib/paymentRuns";
import { sendRemittance } from "@/lib/remittanceSend";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const run = Number.isInteger(id) && id > 0 ? await loadRun(id) : null;
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const g = run.groups[0];
  if (!g) return NextResponse.json({ error: "There's nobody on this run to make a remittance for" }, { status: 409 });
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { email: true } });
  if (!me?.email) return NextResponse.json({ error: "Your login has no email address" }, { status: 400 });
  try {
    await sendRemittance(run, g, [me.email], `TEST: ${g.remittance.subject}`, g.remittance.body, null, true);
  } catch (e) {
    return NextResponse.json({ error: `It didn't send: ${e instanceof Error ? e.message.slice(0, 200) : "email isn't set up"}` }, { status: 502 });
  }
  return NextResponse.json({ sentTo: me.email, supplier: g.party });
}
