// Storage, stage 5 (10 Dec 2026): the billing run.
//  GET ?month=2027-01: what the run would bill up to the end of that month, its checks, the deposits and
//    the last runs. Anyone with Storage.
//  POST { month }: send it to Finance (draft invoices, the TWS recharge). Admins and Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { storageViewer } from "@/lib/storageServer";
import { syncDeposits } from "@/lib/storageBookingServer";
import { defaultMonth } from "@/lib/storageBillingCore";
import { runPreview, RunError, sendRun } from "@/lib/storageBillingServer";

export const dynamic = "force-dynamic";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

async function canSend(userId: number | null, role: string) {
  if (role === "admin") return true;
  if (!userId) return false;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, permissions: true } });
  return !!u && canAccess(parsePerms(u.permissions), "finance", u.role);
}

export async function GET(req: NextRequest) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const month = req.nextUrl.searchParams.get("month") ?? defaultMonth();
  if (!MONTH.test(month)) return NextResponse.json({ error: "Choose a month" }, { status: 400 });
  await syncDeposits();
  return NextResponse.json({ ...(await runPreview(month)), canSend: await canSend(v.userId, v.role) });
}

export async function POST(req: NextRequest) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  if (!(await canSend(v.userId, v.role))) return NextResponse.json({ error: "Only an admin or Finance can send the run" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { month?: unknown };
  const month = typeof body.month === "string" ? body.month : "";
  if (!MONTH.test(month)) return NextResponse.json({ error: "Choose a month" }, { status: 400 });
  try {
    await syncDeposits();
    const sent = await sendRun(month, v.userId);
    return NextResponse.json({ sent, ...(await runPreview(month)), canSend: true });
  } catch (e) {
    if (e instanceof RunError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
