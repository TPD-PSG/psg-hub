// Group H&S routes: the signed-in staff member (admins and members), or a ready-made error response.
import { NextResponse } from "next/server";
import { auth } from "@/auth";

import { companyLimit } from "@/lib/companyScope";

/** The Hub companies a member is limited to (null: all of them). */
export const hsLimit = (me: { userId: number; role: string }) => (me.role === "admin" ? Promise.resolve(null) : companyLimit(me.userId));

export async function hsStaff(): Promise<{ userId: number; role: string; name: string } | NextResponse> {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string; name?: string | null } | undefined;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = user.role ?? "member";
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return { userId: Number(user.id), role, name: user.name ?? "" };
}
