// Group H&S stage 7 (11 Dec 2026): the show's H&S pack on Productions › H&S (null until it's started).
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { packDetail } from "@/lib/hsShow";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "hs");
  if ("error" in access) return access.error;
  if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ pack: null, staff: false });
  const d = await packDetail(Number(id), access.userId, access.role);
  return NextResponse.json(d ?? { pack: null });
}
