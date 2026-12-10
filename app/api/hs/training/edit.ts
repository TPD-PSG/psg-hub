// Group H&S stage 4: who may change ticket types, what needs them, and staff tickets: admins and the
// group H&S leads. Not exported from a route file (Next.js allows only handlers there).
import { NextResponse } from "next/server";
import { hsAccess } from "@/lib/hsPolicy";
import { hsStaff } from "../staff";

export async function trainingEditor(): Promise<{ userId: number; role: string } | NextResponse> {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const a = await hsAccess(me.userId, me.role);
  if (!a.admin && !a.groupLead) return NextResponse.json({ error: "Only admins and the group H&S leads change training and tickets" }, { status: 403 });
  return me;
}

/** A date from the form (YYYY-MM-DD), null when blank, or "bad". */
export function readDate(v: unknown): Date | null | "bad" {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "bad";
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? "bad" : d;
}
