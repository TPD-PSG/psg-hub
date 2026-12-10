// Crew and freelancers type their own bank details (8 Dec 2026, Toby): on the private details link when
// they join, and later in the crew app. Stored where Finance keeps everyone's: on the supplier record
// they're paid through (made for them if there isn't one), encrypted, every change logged, Finance told.
// Until Finance ticks that they've checked it by phone, payment runs warn.
import { prisma } from "@/lib/prisma";
import { checkBank } from "@/lib/wiseCsv";
import { banksFor, saveBank } from "@/lib/supplierBank";

/** Did they fill in any of the bank boxes? (They're optional on the details link.) */
export const anyBank = (b: unknown) => !!b && typeof b === "object" && ["accountName", "sortCode", "accountNumber"].some(k => String((b as Record<string, unknown>)[k] ?? "").trim() !== "");

/** Saves bank details a crew member typed themselves. */
export async function saveOwnBank(crewId: number, raw: unknown) {
  const checked = checkBank((raw ?? {}) as Record<string, unknown>);
  if (!checked.bank) return { error: String(checked.error).replace("their bank account", "your bank account"), status: 400 } as const;
  const crew = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true, company: true, email: true, phone: true, supplierId: true, workerType: true } });
  if (!crew) return { error: "Not found", status: 404 } as const;
  let supplierId = crew.supplierId;
  if (!supplierId) {
    const s = await prisma.supplier.create({ data: { name: crew.company || crew.name, category: crew.workerType === "freelancer" ? "freelancer" : "other", email: crew.email, phone: crew.phone, contactName: crew.company ? crew.name : null, notes: `Paid through the crew directory (${crew.name}).` } });
    await prisma.crew.update({ where: { id: crew.id }, data: { supplierId: s.id } });
    supplierId = s.id;
  }
  const r = await saveBank(supplierId, 0, checked.bank, { name: crew.name });
  if ("error" in r) return { error: r.error ?? "That didn't save", status: r.status ?? 400 } as const;
  return { ok: true, changed: r.changed } as const;
}

/** What the crew app shows them: the name, sort code and last 4 digits, never the full number. */
export async function ownBank(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { supplierId: true } });
  if (!c?.supplierId) return null;
  const b = (await banksFor([c.supplierId])).get(c.supplierId);
  return b ? { accountName: b.accountName, sortCode: b.sortCode, masked: b.masked, receiverType: b.receiverType, changedAt: b.changedAt.toISOString() } : null;
}
