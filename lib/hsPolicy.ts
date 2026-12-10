// Group H&S stage 2 (10 Dec 2026): the policy and arrangements page's data and who may change what.
// Admins and the group H&S leads edit everything here; only an admin issues (signs) a policy version.
// A company's lead (Organisation table) edits their own company's H&S records from stage 3 on.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { hsLeadIds } from "@/lib/incidents";
import { hsCompanies } from "@/lib/hsOverview";
import { policyState, subPolicyState, type PolicySnapshot } from "@/lib/hsPolicyCore";

export const newPolicyToken = () => crypto.randomBytes(18).toString("base64url");

export type HsAccess = { admin: boolean; groupLead: boolean; companyIds: number[] };
/** How this person stands in the H&S section. */
export async function hsAccess(userId: number, role: string): Promise<HsAccess> {
  const admin = role === "admin";
  const staff = admin || role === "member";
  const [leads, roles] = await Promise.all([hsLeadIds(), staff ? prisma.hsRole.findMany({ where: { userId, companyId: { not: null } }, select: { companyId: true } }) : []]);
  return { admin, groupLead: admin || (role === "member" && leads.includes(userId)), companyIds: roles.map(r => r.companyId!) };
}

const VERSION_SELECT = { id: true, number: true, status: true, statement: true, generalPolicy: true, arrangementsText: true, issuedAt: true, reviewDue: true, signedName: true, signedRole: true, signature: true, snapshot: true, fileName: true, publicToken: true, createdAt: true, updatedAt: true } as const;

/** The version in force: the issued one (there's at most one). */
export const currentPolicy = () => prisma.hsPolicyVersion.findFirst({ where: { status: "issued" }, orderBy: { number: "desc" }, select: VERSION_SELECT });

/** The organisation table, site arrangements and sites as they stand (what's printed and snapshotted). */
export async function livePolicyTables(): Promise<PolicySnapshot & { rawRoles: { id: number; title: string; userId: number | null; name: string | null; position: string | null; covers: string | null; companyId: number | null }[] }> {
  const [roles, sites, arrangements] = await Promise.all([
    prisma.hsRole.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.hsSite.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
    prisma.hsArrangement.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
  ]);
  const ids = roles.map(r => r.userId).filter((x): x is number => x != null);
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = new Map(users.map(u => [u.id, u.name]));
  const who = (r: (typeof roles)[number]) => [r.userId ? nameOf.get(r.userId) : r.name, r.position].filter(Boolean).join(", ");
  return {
    roles: roles.map(r => ({ title: r.title, who: who(r), covers: r.covers })),
    rawRoles: roles.map(r => ({ id: r.id, title: r.title, userId: r.userId, name: r.name, position: r.position, covers: r.covers, companyId: r.companyId })),
    sites,
    arrangements: arrangements.map(a => ({ label: a.label, values: parseValues(a.values) })),
  };
}
export function parseValues(s: string): Record<string, string> {
  try { const v = JSON.parse(s); return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "string")) as Record<string, string> : {}; } catch { return {}; }
}

/** Who has to sign: every staff login (by their home company) and every crew member. */
export async function readStatus(versionId: number | null, opts: { names: boolean }) {
  const [companies, staff, crewCount, reads] = await Promise.all([
    hsCompanies(),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, homeEntityId: true }, orderBy: { name: "asc" } }),
    prisma.crew.count(),
    versionId ? prisma.hsPolicyRead.findMany({ where: { versionId }, select: { userId: true, crewId: true } }) : Promise.resolve([] as { userId: number | null; crewId: number | null }[]),
  ]);
  const signedUsers = new Set(reads.map(r => r.userId).filter(Boolean));
  const groupOf = (homeEntityId: number | null) => {
    const c = companies.find(x => x.entityId != null && x.entityId === homeEntityId && !x.productions);
    return c ? c.name : "PSG staff";
  };
  const groups = new Map<string, { label: string; total: number; signed: number; waiting: string[] }>();
  for (const u of staff) {
    const label = groupOf(u.homeEntityId);
    const g = groups.get(label) ?? { label, total: 0, signed: 0, waiting: [] };
    g.total++;
    if (signedUsers.has(u.id)) g.signed++; else if (opts.names) g.waiting.push(u.name);
    groups.set(label, g);
  }
  const ordered = [...groups.values()].sort((a, b) => (a.label === "PSG staff" ? -1 : b.label === "PSG staff" ? 1 : a.label.localeCompare(b.label)));
  return { staff: ordered, crew: { total: crewCount, signed: reads.filter(r => r.crewId != null).length } };
}

/** Everything the Policy and arrangements page shows. */
export async function policyPage(userId: number, role: string) {
  const access = await hsAccess(userId, role);
  const editor = access.groupLead;
  const [versions, current, tables, subs, companies] = await Promise.all([
    prisma.hsPolicyVersion.findMany({ orderBy: { number: "desc" }, select: { ...VERSION_SELECT, _count: { select: { reads: true } } } }),
    currentPolicy(),
    livePolicyTables(),
    prisma.hsSubPolicy.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    hsCompanies(),
  ]);
  const itemIds = subs.map(s => s.complianceItemId).filter((x): x is number => x != null);
  const items = itemIds.length ? await prisma.complianceItem.findMany({ where: { id: { in: itemIds }, archived: false }, select: { id: true, name: true, version: true, reviewAt: true, expiresAt: true } }) : [];
  const myRead = current ? await prisma.hsPolicyRead.findFirst({ where: { versionId: current.id, userId }, select: { signedAt: true } }) : null;
  const draft = versions.find(v => v.status === "draft") ?? null;
  return {
    me: { ...access, editor, readAt: myRead?.signedAt ?? null },
    state: policyState(current),
    current: current ? { ...current, snapshot: current.snapshot ? (JSON.parse(current.snapshot) as PolicySnapshot) : null } : null,
    draft,
    versions: versions.map(v => ({ id: v.id, number: v.number, status: v.status, issuedAt: v.issuedAt, reviewDue: v.reviewDue, signedName: v.signedName, fileName: v.fileName, reads: v._count.reads, hasText: !!(v.statement || v.generalPolicy || v.arrangementsText) })),
    roles: tables.rawRoles.map(r => ({ ...r, who: tables.roles[tables.rawRoles.indexOf(r)].who })),
    sites: tables.sites,
    arrangements: tables.arrangements,
    subPolicies: subs.map(s => {
      const item = items.find(i => i.id === s.complianceItemId) ?? null;
      return { id: s.id, name: s.name, complianceItemId: item?.id ?? null, item: item ? { name: item.name, version: item.version } : null, state: subPolicyState(item) };
    }),
    reads: await readStatus(current?.id ?? null, { names: editor }),
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    // For editors: people to name in the organisation table and the register's policies to link
    staff: editor ? await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : null,
    registerPolicies: editor ? await prisma.complianceItem.findMany({ where: { archived: false, category: "policy" }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : null,
  };
}
export type PolicyPage = Awaited<ReturnType<typeof policyPage>>;
