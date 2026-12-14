import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { calendarEvents } from "@/lib/calendarEvents";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  return NextResponse.json(await calendarEvents({ id: u?.id ? Number(u.id) : undefined, role: u?.role ?? "member", permissions: u?.permissions ?? null }));
}
