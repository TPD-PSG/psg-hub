// Merging one client into another (13 Dec 2026): everything that points at the one going (deals, shows,
// quotes, jobs, invoices, hires, storage, contacts, logins, notes, files...) moves to the one kept, the kept
// one fills its blanks from it, a note records the merge, and the other client is deleted. All in one go.
import { prisma } from "@/lib/prisma";
import { lookAlikePairs, mergedFields, type MergeClient } from "@/lib/clientMergeCore";

const CLIENT_SELECT = {
  id: true, name: true, type: true, website: true, address: true, notes: true, billingName: true, billingAddress: true, billingEmail: true,
  paymentTermsDays: true, accountRef: true, twsAccountRef: true, companyNumber: true, targetAccount: true, targetOwnerId: true, targetSource: true,
  archivedAt: true, sageNew: true, sageSetupId: true, twsSageNew: true, twsSageSetupId: true,
} as const;

/** Each table that points at a client, and how many rows of it point at this one. */
const LINKS = [
  { label: "deals", count: (id: number) => prisma.opportunity.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.opportunity.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "productions", count: (id: number) => prisma.production.count({ where: { bdClientId: id } }), move: (from: number, to: number) => prisma.production.updateMany({ where: { bdClientId: from }, data: { bdClientId: to } }) },
  { label: "quotes", count: (id: number) => prisma.quote.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.quote.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "jobs", count: (id: number) => prisma.job.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.job.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "invoices", count: (id: number) => prisma.companyInvoice.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.companyInvoice.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "repeating invoices", count: (id: number) => prisma.recurringInvoice.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.recurringInvoice.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "statements sent", count: (id: number) => prisma.statementSent.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.statementSent.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "hires", count: (id: number) => prisma.rentalHire.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.rentalHire.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "rentals emails", count: (id: number) => prisma.rentalEmailSend.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.rentalEmailSend.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "storage bookings", count: (id: number) => prisma.storageBooking.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.storageBooking.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "storage charges", count: (id: number) => prisma.storageCharge.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.storageCharge.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "contacts", count: (id: number) => prisma.contact.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.contact.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "client logins", count: (id: number) => prisma.user.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.user.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "login invites", count: (id: number) => prisma.userInvite.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.userInvite.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "notes", count: (id: number) => prisma.clientNote.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.clientNote.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "tasks", count: (id: number) => prisma.task.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.task.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
  { label: "files", count: (id: number) => prisma.clientFile.count({ where: { clientId: id } }), move: (from: number, to: number) => prisma.clientFile.updateMany({ where: { clientId: from }, data: { clientId: to } }) },
];

export async function duplicateCandidates() {
  const [clients, dismissed] = await Promise.all([
    prisma.client.findMany({ select: CLIENT_SELECT, take: 20000 }),
    prisma.clientNotDuplicate.findMany({ select: { aId: true, bId: true } }),
  ]);
  return lookAlikePairs(clients as MergeClient[], new Set(dismissed.map(d => `${d.aId}:${d.bId}`)));
}

/** What a merge would do, without doing it. */
export async function mergePreview(keepId: number, dropId: number) {
  if (keepId === dropId) return { error: "Pick two different clients" } as const;
  const [keep, drop] = await Promise.all([prisma.client.findUnique({ where: { id: keepId }, select: CLIENT_SELECT }), prisma.client.findUnique({ where: { id: dropId }, select: CLIENT_SELECT })]);
  if (!keep || !drop) return { error: "Not found" } as const;
  const counts = await Promise.all(LINKS.map(async l => ({ label: l.label, n: await l.count(dropId) })));
  const m = mergedFields(keep as MergeClient, drop as MergeClient);
  return { keep, drop, moves: counts.filter(c => c.n > 0), filled: m.filled, clashes: m.clashes, data: m.data } as const;
}

export async function mergeClients(keepId: number, dropId: number, userId: number | null) {
  const p = await mergePreview(keepId, dropId);
  if ("error" in p) return p;
  const data: Record<string, unknown> = { ...p.data };
  // A Sage code taken from the one going keeps its Sage set-up state with it
  if ("accountRef" in data) { data.sageNew = p.drop.sageNew; data.sageSetupId = p.drop.sageSetupId; }
  if ("twsAccountRef" in data) { data.twsSageNew = p.drop.twsSageNew; data.twsSageSetupId = p.drop.twsSageSetupId; }
  const moved = p.moves.map(m => `${m.n} ${m.label}`).join(", ") || "nothing linked";
  await prisma.$transaction([
    ...LINKS.map(l => l.move(dropId, keepId)),
    prisma.client.update({ where: { id: keepId }, data }),
    prisma.clientNote.create({
      data: {
        clientId: keepId, userId, kind: "note",
        text: `Merged in "${p.drop.name}" (moved ${moved})${p.filled.length ? `; filled in ${p.filled.join(", ")}` : ""}${p.clashes.length ? `; kept this client's ${p.clashes.map(c => `${c.field} over "${c.drop}"`).join(", ")}` : ""}.`,
      },
    }),
    prisma.clientNotDuplicate.deleteMany({ where: { OR: [{ aId: dropId }, { bId: dropId }] } }),
    prisma.client.delete({ where: { id: dropId } }),
  ]);
  return { ok: true, moved: p.moves, filled: p.filled, clashes: p.clashes } as const;
}
