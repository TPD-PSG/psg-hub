// Who can approve the Friday email, and whether it's drafted on Thursdays (stage 5). { approverIds, autoDraft }
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const want = Array.isArray(b.approverIds) ? [...new Set((b.approverIds as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0))] : null;
  if (!want) return bad("Pick the approvers");
  const real = await prisma.user.count({ where: { id: { in: want }, role: { in: ["admin", "member"] } } });
  if (real !== want.length) return bad("Approvers must be PSG staff");
  const data = { emailApprovers: JSON.stringify(want), emailAutoDraft: b.autoDraft !== false };
  await prisma.rentalOfferSettings.upsert({ where: { entityId: s.space.id }, create: { entityId: s.space.id, ...data }, update: data });
  return NextResponse.json({ settings: { approverIds: want, autoDraft: data.emailAutoDraft } });
}
