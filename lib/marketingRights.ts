// Asking a production's client to OK its photos for marketing (6 Dec 2026). The Hub drafts the
// email; a person checks it and presses Send. Nothing is logged as sent unless the email went.
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mail";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sends a checked email; false if it didn't go. */
export async function sendRightsEmail(to: string, subject: string, body: string, replyTo: string | null): Promise<boolean> {
  try {
    await sendEmail({ to, subject, html: `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${esc(body)}</div>`, replyTo: replyTo ?? undefined });
    return true;
  } catch (e) {
    console.error("[marketing rights email]", e instanceof Error ? e.message : e);
    return false;
  }
}

/** The client contacts of a production, the producer first. */
export async function productionContacts(productionId: number) {
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { bdClient: { select: { contacts: { where: { email: { not: null } }, select: { name: true, role: true, email: true } } } } } });
  const list = (p?.bdClient?.contacts ?? []).filter(c => c.email);
  return list.sort((a, b) => Number(/produc/i.test(b.role ?? "")) - Number(/produc/i.test(a.role ?? "")));
}
