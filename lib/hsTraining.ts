// Group H&S stage 4 (10 Dec 2026): the training and tickets matrix, and the booking check.
// Rows come from the records the Hub already keeps (no copies):
//   crew directory (crew and freelancers): tickets on their crew record; Rentals & Crew and/or TWS
//   PSG staff logins: PSG, plus any company they're H&S lead for; tickets on their crew record if they
//     have one (the crew app login), and HsTicket for the rest
//   TWS staff profiles not linked to the crew directory: TWS; tickets in HsTicket
// Changing the ticket types, what needs them, and staff tickets: admins and the group H&S leads.
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { bestTicket, cellState, crewCompanies, daysLeft, goodUntil, ticketGapLine, typesFor, TICKET_WARN_DAYS, type CellState, type HeldTicket } from "@/lib/hsTrainingCore";

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const ukDate = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const ticketTypes = (withArchived = false) =>
  prisma.hsTicketType.findMany({ where: withArchived ? {} : { archived: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true, kinds: true, words: true, archived: true, sortOrder: true } });

type Person = { key: string; kind: "crew" | "user" | "profile"; id: number; name: string; companies: Set<string>; href: string | null; held: HeldTicket[]; skills: number[]; userId: number | null };

export async function trainingMatrix(userId: number, role: string, limit: number[] | null, now = new Date()) {
  const [access, all, types, needs] = await Promise.all([
    hsAccess(userId, role), hsCompanies(), ticketTypes(),
    prisma.hsTicketNeed.findMany({ select: { id: true, typeId: true, skillId: true, companyId: true } }),
  ]);
  const companies = visibleCompanies(all, limit);
  const codeOf = new Map(all.map(c => [c.id, c.code]));
  const tws = all.find(c => c.code === "TWS");
  const [crew, staff, roles, profiles, staffTickets] = await Promise.all([
    prisma.crew.findMany({ select: { id: true, name: true, worksFor: true, userId: true, qualifications: { select: { id: true, kind: true, title: true, expiresAt: true } }, skillLevels: { where: { level: { gte: 1 } }, select: { skillId: true } } } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true } }),
    prisma.hsRole.findMany({ where: { userId: { not: null }, companyId: { not: null } }, select: { userId: true, companyId: true } }),
    tws?.entityId ? prisma.staffProfile.findMany({ where: { entityId: tws.entityId, archived: false }, select: { id: true, name: true, crewId: true } }) : Promise.resolve([]),
    prisma.hsTicket.findMany({ select: { id: true, typeId: true, userId: true, staffProfileId: true, title: true, expiresAt: true, type: { select: { name: true } } } }),
  ]);

  const people = new Map<string, Person>();
  const crewByUser = new Map<number, Person>();
  for (const c of crew) {
    const p: Person = {
      key: `crew${c.id}`, kind: "crew", id: c.id, name: c.name, companies: new Set(crewCompanies(c.worksFor)), href: `/crew/${c.id}`, userId: c.userId,
      held: c.qualifications.flatMap(q => typesFor(q, types).map(typeId => ({ typeId, expiresAt: iso(q.expiresAt), title: q.title || q.kind, source: "crew" as const, id: q.id }))),
      skills: c.skillLevels.map(s => s.skillId),
    };
    people.set(p.key, p);
    if (c.userId) crewByUser.set(c.userId, p);
  }
  for (const u of staff) {
    const p = crewByUser.get(u.id) ?? { key: `user${u.id}`, kind: "user" as const, id: u.id, name: u.name || u.email, companies: new Set<string>(), href: null, held: [], skills: [], userId: u.id };
    p.companies.add("PSG");
    for (const r of roles) if (r.userId === u.id && codeOf.has(r.companyId!)) p.companies.add(codeOf.get(r.companyId!)!);
    people.set(p.key, p);
  }
  const profileRow = new Map<number, Person>();
  for (const s of profiles) {
    const linked = s.crewId ? people.get(`crew${s.crewId}`) : undefined;
    if (linked) { linked.companies.add("TWS"); continue; }
    const p: Person = { key: `profile${s.id}`, kind: "profile", id: s.id, name: s.name, companies: new Set(["TWS"]), href: null, held: [], skills: [], userId: null };
    people.set(p.key, p);
    profileRow.set(s.id, p);
  }
  for (const t of staffTickets) {
    const p = t.userId ? (crewByUser.get(t.userId) ?? people.get(`user${t.userId}`)) : t.staffProfileId ? profileRow.get(t.staffProfileId) : undefined;
    if (p) p.held.push({ typeId: t.typeId, expiresAt: iso(t.expiresAt), title: t.title || t.type.name, source: "staff", id: t.id });
  }

  const visible = new Set(companies.map(c => c.code));
  const companyNeeds = new Map<string, Set<number>>(), skillNeeds = new Map<number, Set<number>>();
  for (const n of needs) {
    if (n.companyId && codeOf.has(n.companyId)) { const k = codeOf.get(n.companyId)!; companyNeeds.set(k, (companyNeeds.get(k) ?? new Set()).add(n.typeId)); }
    if (n.skillId) skillNeeds.set(n.skillId, (skillNeeds.get(n.skillId) ?? new Set()).add(n.typeId));
  }
  const rows = [...people.values()].filter(p => [...p.companies].some(c => visible.has(c))).map(p => {
    const needed = new Set<number>();
    for (const c of p.companies) for (const t of companyNeeds.get(c) ?? []) needed.add(t);
    for (const s of p.skills) for (const t of skillNeeds.get(s) ?? []) needed.add(t);
    const cells: Record<number, { state: CellState; expiresAt: string | null; title: string | null }> = {};
    for (const t of types) {
      const best = bestTicket(p.held.filter(h => h.typeId === t.id));
      cells[t.id] = { state: cellState(best, needed.has(t.id), now), expiresAt: best?.expiresAt ?? null, title: best?.title ?? null };
    }
    const tickets = p.held.map(h => ({ ...h, type: types.find(t => t.id === h.typeId)?.name ?? "" }));
    return { key: p.key, kind: p.kind, id: p.id, name: p.name, companies: [...p.companies].sort(), href: p.href, cells, tickets };
  }).sort((a, b) => a.name.localeCompare(b.name));

  // Expiring soon: held tickets of the visible people, from 30 days gone to 60 days ahead (one line each)
  const expiring: { who: string; key: string; ticket: string; at: string; left: number }[] = [];
  for (const r of rows) {
    const seen = new Set<string>();
    for (const t of r.tickets) {
      const left = daysLeft(t.expiresAt, now);
      if (left === null || left < -30 || left > TICKET_WARN_DAYS || seen.has(`${t.source}${t.id}`)) continue;
      seen.add(`${t.source}${t.id}`);
      expiring.push({ who: r.name, key: r.key, ticket: t.title, at: t.expiresAt!, left });
    }
  }
  expiring.sort((a, b) => a.at.localeCompare(b.at));

  const edit = access.admin || access.groupLead;
  const skills = edit ? await prisma.skill.findMany({ where: { archived: false }, orderBy: [{ group: { position: "asc" } }, { position: "asc" }], select: { id: true, name: true, group: { select: { name: true } } } }) : [];
  return {
    me: { edit },
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    types: types.map(t => ({ id: t.id, name: t.name, kinds: t.kinds, words: t.words })),
    needs: needs.map(n => ({ ...n, skill: n.skillId ? (skills.find(s => s.id === n.skillId)?.name ?? null) : null, company: n.companyId ? (codeOf.get(n.companyId) ?? null) : null })),
    skills: skills.map(s => ({ id: s.id, name: s.name, group: s.group.name })),
    people: rows,
    expiring: expiring.slice(0, 50),
  };
}
export type TrainingMatrix = Awaited<ReturnType<typeof trainingMatrix>>;

/** Every ticket a person holds, by type: crew record tickets and staff tickets (for their login too). */
async function heldBy(who: { crewId?: number; userId?: number }, types: { id: number; name: string; kinds: string; words: string }[]) {
  const crew = who.crewId
    ? await prisma.crew.findUnique({ where: { id: who.crewId }, select: { name: true, userId: true, qualifications: { select: { kind: true, title: true, expiresAt: true } } } })
    : who.userId ? await prisma.crew.findUnique({ where: { userId: who.userId }, select: { name: true, userId: true, qualifications: { select: { kind: true, title: true, expiresAt: true } } } }) : null;
  const userId = who.userId ?? crew?.userId ?? null;
  const user = who.userId ? await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true, email: true } }) : null;
  const held: { typeId: number; expiresAt: string | null }[] = [];
  for (const q of crew?.qualifications ?? []) for (const typeId of typesFor(q, types)) held.push({ typeId, expiresAt: iso(q.expiresAt) });
  if (userId) for (const t of await prisma.hsTicket.findMany({ where: { userId }, select: { typeId: true, expiresAt: true } })) held.push({ typeId: t.typeId, expiresAt: iso(t.expiresAt) });
  return { name: user?.name || user?.email || crew?.name || "They", held };
}

/** The tickets a role's skill needs that this person hasn't got in date for the last day booked (null = fine). */
export async function ticketGap(who: { crewId?: number; userId?: number }, role: { role: string; skillId?: number | null }, dates: string[]) {
  if (!role.skillId || !dates.length) return null;
  const needs = await prisma.hsTicketNeed.findMany({ where: { skillId: role.skillId, type: { archived: false } }, select: { type: { select: { id: true, name: true, kinds: true, words: true } } } });
  if (!needs.length) return null;
  const types = needs.map(n => n.type);
  const lastDay = [...dates].sort().pop()!;
  const { name, held } = await heldBy(who, types);
  const missing = types.flatMap(t => {
    const mine = held.filter(h => h.typeId === t.id);
    if (goodUntil(mine, lastDay)) return [];
    const best = bestTicket(mine);
    return [{ name: t.name, ranOut: best?.expiresAt ? ukDate(best.expiresAt) : null }];
  });
  return missing.length ? { missing: missing.map(m => m.name), line: ticketGapLine(name, role.role, missing) } : null;
}
