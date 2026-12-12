// Crew and freelancers type their own bank details (8 Dec 2026, Toby): on the private details link when
// they join, and later in the crew app. Stored where Finance keeps everyone's: on the supplier record
// they're paid through (made for them if there isn't one), encrypted, every change logged, Finance told.
// Until Finance ticks that they've checked it by phone, payment runs warn.
import { prisma } from "@/lib/prisma";
import { checkBank } from "@/lib/wiseCsv";
import { banksFor, saveBank } from "@/lib/supplierBank";
import { mailConfigured, sendEmail } from "@/lib/mail";

const esc = (v: string) => v.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));

/** Did they fill in any of the bank boxes? (They're optional on the details link.) */
export const anyBank = (b: unknown) => !!b && typeof b === "object" && ["accountName", "sortCode", "accountNumber"].some(k => String((b as Record<string, unknown>)[k] ?? "").trim() !== "");

/** Saves bank details a crew member typed themselves. */
export async function saveOwnBank(crewId: number, raw: unknown) {
  const checked = checkBank((raw ?? {}) as Record<string, unknown>);
  if (!checked.bank) return { error: String(checked.error).replace("their bank account", "your bank account"), status: 400 } as const;
  const crew = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true, company: true, email: true, phone: true, supplierId: true, workerType: true } });
  if (!crew) return { error: "Not found", status: 404 } as const;
  let supplierId = crew.supplierId;
  // Paid through a company's supplier record Finance linked them to (13 Dec 2026): that account is the
  // company's, so only Finance changes it
  if (supplierId) {
    const sup = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { name: true } });
    const own = (n: string | null | undefined) => !!n && sup?.name.trim().toLowerCase() === n.trim().toLowerCase();
    if (sup && !own(crew.name) && !own(crew.company)) return { error: `You're paid through ${sup.name}, so its bank details are changed by our Finance team: email them the new details and they'll ring you to check`, status: 409 } as const;
  }
  if (!supplierId) {
    const s = await prisma.supplier.create({ data: { name: crew.company || crew.name, category: crew.workerType === "freelancer" ? "freelancer" : "other", email: crew.email, phone: crew.phone, contactName: crew.company ? crew.name : null, notes: `Paid through the crew directory (${crew.name}).` } });
    await prisma.crew.update({ where: { id: crew.id }, data: { supplierId: s.id } });
    supplierId = s.id;
  }
  const r = await saveBank(supplierId, 0, checked.bank, { name: crew.name });
  if ("error" in r) return { error: r.error ?? "That didn't save", status: r.status ?? 400 } as const;
  // Tell them at the address we already had (13 Dec 2026): if someone else got into their account and
  // changed where we pay them, this is how they'd find out
  if (r.changed) await tellThem(crew.email, crew.name).catch(e => console.error("[crew bank] email", e instanceof Error ? e.message : e));
  return { ok: true, changed: r.changed } as const;
}

/** What the crew app shows them: the name, sort code and last 4 digits, never the full number. */
export async function ownBank(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { supplierId: true } });
  if (!c?.supplierId) return null;
  const b = (await banksFor([c.supplierId])).get(c.supplierId);
  return b ? { accountName: b.accountName, sortCode: b.sortCode, masked: b.masked, receiverType: b.receiverType, changedAt: b.changedAt.toISOString() } : null;
}

async function tellThem(email: string | null, name: string) {
  const to = email?.trim();
  if (!to || /\.test$/i.test(to) || !mailConfigured()) return; // .test addresses are made-up ones (tests)
  await sendEmail({
    to, subject: "Your bank details for PSG were changed",
    html: `<p>Hi ${esc(name.split(/\s+/)[0] ?? name)},</p><p>The bank account we pay you into was just changed in the PSG crew app.</p><p>If that was you, there's nothing to do: we'll ring you to check before we pay into it.</p><p><strong>If it wasn't you</strong>, call us straight away on the number you have for us, and change your crew app password.</p><p>Production Solutions Group</p>`,
  });
}
