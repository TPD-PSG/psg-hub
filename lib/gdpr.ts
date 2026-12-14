// GDPR (14 Dec 2026): one person's data, found by their email. Admins only (the route checks).
// Find: what's held. Export: a download of it, secrets left out. Erase: contact details and personal
// records deleted; their login, crew record and staff profile kept as "Removed person" so the shows,
// bookings, pay and invoices they were part of still add up. Money records are kept (six years).
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { forExport, REMOVED_NAME, removedEmail, sameEmail, SOURCES, withoutEmail, type SourceModel } from "@/lib/gdprCore";

type Row = Record<string, unknown> & { id?: number };
type Delegate = {
  findMany(args: unknown): Promise<Row[]>;
  deleteMany(args: unknown): Promise<{ count: number }>;
  update(args: unknown): Promise<unknown>;
};
const model = (m: SourceModel) => (prisma as unknown as Record<string, Delegate>)[m];

export type Found = { model: SourceModel; label: string; erase: "delete" | "anonymise" | "keep"; rows: Row[] };

export async function findPerson(email: string): Promise<{ found: Found[]; userIds: number[]; crewIds: number[] }> {
  const found: Found[] = [];
  for (const s of SOURCES) {
    const rows = (await model(s.model).findMany({ where: { email: { contains: email } }, take: 500 })).filter(r => sameEmail(r.email, email));
    found.push({ model: s.model, label: s.label, erase: s.erase, rows });
  }
  const userIds = found.find(f => f.model === "user")!.rows.map(r => r.id!);
  // Their crew record, by email or by their login
  const crew = found.find(f => f.model === "crew")!;
  if (userIds.length) {
    for (const r of await prisma.crew.findMany({ where: { userId: { in: userIds } } })) if (!crew.rows.some(x => x.id === r.id)) crew.rows.push(r as Row);
  }
  const crewIds = crew.rows.map(r => r.id!);
  const staff = found.find(f => f.model === "staffProfile")!;
  if (crewIds.length) {
    for (const r of await prisma.staffProfile.findMany({ where: { crewId: { in: crewIds } } })) if (!staff.rows.some(x => x.id === r.id)) staff.rows.push(r as Row);
  }
  return { found: found.filter(f => f.rows.length), userIds, crewIds };
}

/** Everything held about them, for a subject access request. */
export async function exportPerson(email: string) {
  const { found, userIds, crewIds } = await findPerson(email);
  const ids = { in: userIds }, cids = { in: crewIds };
  const [notifications, leave, picks, expenses, quals, unavailable, privateHeld, actions] = await Promise.all([
    prisma.notification.findMany({ where: { userId: ids }, orderBy: { createdAt: "desc" }, take: 1000, select: { title: true, body: true, link: true, createdAt: true, read: true } }),
    prisma.leaveRequest.findMany({ where: { userId: ids } }),
    prisma.crewPlanPick.findMany({ where: { crewId: cids }, select: { status: true, dayIds: true, answer: true, answeredAt: true, createdAt: true, plan: { select: { name: true, number: true } } } }),
    prisma.crewExpense.findMany({ where: { crewId: cids } }),
    prisma.crewQualification.findMany({ where: { crewId: cids } }),
    prisma.crewUnavailable.findMany({ where: { crewId: cids } }),
    prisma.crewPrivate.count({ where: { crewId: cids } }),
    prisma.auditEntry.findMany({ where: { byId: ids }, orderBy: { at: "desc" }, take: 1000 }).catch(() => []),
  ]);
  const clean = (rows: unknown[]) => rows.map(r => forExport(r as Record<string, unknown>));
  return {
    about: email,
    madeAt: new Date().toISOString(),
    note: "Everything the PSG Hub holds that is matched to this email. Passwords, sign-in secrets and links are left out; files can be sent separately.",
    records: Object.fromEntries(found.map(f => [f.label, clean(f.rows)])),
    linked: {
      notifications: clean(notifications), leave: clean(leave), crewBookings: clean(picks), crewExpenses: clean(expenses),
      qualifications: clean(quals), unavailableDates: clean(unavailable), changesTheyMade: clean(actions),
      ...(privateHeld ? { privateDetails: "Passport, bank and other private details are held sealed. Finance can give them a copy." } : {}),
    },
  };
}

/** Erase them. Returns what was done, by record type. Never the person doing it, or the last active admin. */
export async function erasePerson(email: string, byUserId: number): Promise<{ error: string } | { done: Record<string, number>; kept: string[] }> {
  const { found, userIds, crewIds } = await findPerson(email);
  if (userIds.includes(byUserId)) return { error: "You can't erase your own data here. Ask another admin." };
  const admins = await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } });
  if (admins.length && admins.every(a => userIds.includes(a.id))) return { error: "That's the last admin: add another admin first." };

  const done: Record<string, number> = {};
  const kept: string[] = [];
  const bump = (k: string, n = 1) => { if (n) done[k] = (done[k] ?? 0) + n; };
  for (const f of found) {
    if (f.erase === "keep") { kept.push(f.label); continue; }
    if (f.erase !== "delete") continue;
    // A record shared with other people's addresses (a client contact's "a@x, b@y"): only theirs is taken out
    const shared = f.rows.filter(r => withoutEmail(r.email, email) !== null);
    for (const r of shared) { await model(f.model).update({ where: { id: r.id }, data: { email: withoutEmail(r.email, email) } }); bump(`${f.label} (their address taken off)`); }
    const ids = f.rows.filter(r => !shared.includes(r)).map(r => r.id!).filter(Number.isInteger);
    if (!ids.length) continue;
    if (f.model === "recApplicant") await prisma.staffFile.deleteMany({ where: { applicantId: { in: ids } } });
    try { bump(f.label, (await model(f.model).deleteMany({ where: { id: { in: ids } } })).count); }
    catch { kept.push(`${f.label} (linked to other records, so left: remove it by hand)`); }
  }
  if (crewIds.length) {
    await prisma.$transaction([
      prisma.crewPrivate.deleteMany({ where: { crewId: { in: crewIds } } }),
      prisma.crewQualification.deleteMany({ where: { crewId: { in: crewIds } } }),
      prisma.crewUnavailable.deleteMany({ where: { crewId: { in: crewIds } } }),
      ...crewIds.map(id => prisma.crew.update({ where: { id }, data: {
        name: REMOVED_NAME, email: null, phone: null, company: null, homePostcode: null, notes: null, skillNotes: null,
        insuranceProvider: null, insurancePolicyNo: null, insuranceExpiry: null, insuranceCoverType: null, insuranceFileName: null, insuranceMime: null, insuranceFileKey: null, insuranceData: "",
        detailsToken: null, detailsUntil: null,
      } })),
    ]);
    bump("Crew or freelancer record", crewIds.length);
  }
  const staff = found.find(f => f.model === "staffProfile")?.rows.map(r => r.id!) ?? [];
  for (const id of staff) await prisma.staffProfile.update({ where: { id }, data: { name: REMOVED_NAME, email: null, phone: null, photoKey: null, photoData: null, photoMime: null, notes: null, experience: null, archived: true } });
  bump("Workshop staff profile", staff.length);
  if (userIds.length) {
    const now = new Date();
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.notificationPref.deleteMany({ where: { userId: { in: userIds } } }),
      ...userIds.map(id => prisma.user.update({ where: { id }, data: {
        name: REMOVED_NAME, email: removedEmail("user", id), mobile: null, avatarUrl: null, preferences: null,
        passwordHash: randomBytes(32).toString("hex"), totpSecret: null, totpPending: null, totpRecovery: null, totpOnAt: null,
        whatsappOptIn: false, teamsConversationId: null, teamsServiceUrl: null, teamsLinkedAt: null,
        deactivatedAt: now, sessionsFrom: now,
      } })),
    ]);
    bump("Hub login", userIds.length);
  }
  return { done, kept };
}
