// What the Friday email page gets for an email (rentals website stage 5, 11 Dec 2026)
import { prisma } from "@/lib/prisma";
import { emailResults } from "@/lib/rentalEmail";

export const EMAIL_SELECT = { id: true, sendAt: true, subject: true, intro: true, status: true, approvedAt: true, approvedById: true, startedAt: true, sentAt: true, recipients: true, lastError: true, updatedAt: true } as const;

export async function emailOut(id: number) {
  const e = await prisma.rentalEmail.findUnique({ where: { id }, select: EMAIL_SELECT });
  if (!e) return null;
  const by = e.approvedById ? await prisma.user.findUnique({ where: { id: e.approvedById }, select: { name: true } }) : null;
  return { ...e, approvedBy: by?.name ?? null, results: ["sending", "sent"].includes(e.status) ? await emailResults(e.id) : null };
}
