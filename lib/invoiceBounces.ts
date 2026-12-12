// Bounced invoice emails (12 Dec 2026): a bounce found in finance@'s inbox marks the invoices it was
// about as "Didn't arrive" (lib/invoiceBounce.ts) and tells Finance. Sending again clears it.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { markBounced } from "./invoiceBounce.ts";

/** Marks the invoices a bounce is about and tells Finance. Returns how many were marked. */
export async function recordBounce(x: { subject: string; text: string; receivedAt: Date }) {
  const { invs, note } = await markBounced(prisma as never, x);
  if (!invs.length) return 0;
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  const ids = users.filter(u => {
    if (u.role === "admin") return true;
    const p = parsePerms(u.permissions);
    if (!canAccess(p, "finance", u.role)) return false;
    const limit = p.entityIds ?? p.spaceEntityIds;
    return !Array.isArray(limit) || invs.some(i => i.entityId != null && limit.map(Number).includes(i.entityId));
  }).map(u => u.id);
  const nums = invs.map(i => i.number).join(", ");
  await notify(ids, { title: `Invoice email didn't arrive: ${invs[0].party} · ${invs.length === 1 ? "invoice" : "invoices"} ${nums}`, body: `${note} Check the address and press Send again.`, link: "/finance?tab=sales", kind: "invoice_bounced" });
  return invs.length;
}
