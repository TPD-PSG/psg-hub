// Closed books (13 Dec 2026): Finance set a date the books are closed up to (e.g. the end of the last VAT
// quarter). Anything dated on or before it (an invoice by its date, a payment by the day it was paid) can
// be changed, voided or have payments taken off only by an admin, who gives a reason.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fmtDate } from "@/lib/format";
import { inClosedPeriod } from "@/lib/sageCore";

const KEY = "finance.closedUpTo";

export async function closedUpTo(): Promise<string | null> {
  const v = (await prisma.setting.findUnique({ where: { key: KEY } }))?.value ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}
export async function setClosedUpTo(v: string | null) {
  if (!v) { await prisma.setting.deleteMany({ where: { key: KEY } }); return; }
  await prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: v }, update: { value: v } });
}

/** A 403 for someone who isn't an admin when any of these dates is in the closed period, else null. */
export async function closedBlock(dates: (Date | string | null | undefined)[], admin: boolean) {
  const upTo = await closedUpTo();
  if (!upTo || !dates.some(d => inClosedPeriod(d, upTo))) return { closed: false as const, error: null };
  if (admin) return { closed: true as const, error: null };
  return { closed: true as const, error: NextResponse.json({ error: `The books are closed up to ${fmtDate(upTo)}, so only an admin can change this.` }, { status: 403 }) };
}
