// Group H&S stage 6 (10 Dec 2026): incidents, actions and phones, on the server.
//  - An incident (from any show, workshop or the phone) can reopen a risk assessment: the assessment is
//    due for review now, says why, and a review action goes on the incident.
//  - Toolbox talks with attendance.
//  - "My H&S" on a phone (board 7): report something, what to read and sign, my tickets, who's on site.
import { myPacksToRead } from "@/lib/hsPackParts";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { incidentPath, incidentRef } from "@/lib/incidentsCore";
import { hsAccess, currentPolicy, parseValues } from "@/lib/hsPolicy";
import { hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { canEdit } from "@/lib/hsRa";
import { bestTicket, daysLeft, typesFor, TICKET_WARN_DAYS, type TicketType } from "@/lib/hsTrainingCore";

const DAY = 86400e3;

/** Risk assessments an incident can be linked to: every one in the register that isn't archived. */
export async function raOptions(limit: number[] | null) {
  const companies = visibleCompanies(await hsCompanies(), limit);
  const ras = await prisma.hsRiskAssessment.findMany({
    where: { companyId: { in: companies.map(c => c.id) }, status: { not: "archived" }, library: false },
    orderBy: { ref: "asc" }, select: { id: true, ref: true, title: true, status: true, company: { select: { code: true } } },
  });
  return ras.map(r => ({ id: r.id, ref: r.ref, title: r.title, status: r.status, company: r.company.code }));
}

/** Link an incident to the risk assessment it touches, and reopen that assessment: due for review now,
 *  with the reason, and an action on the incident to review it (the company's H&S lead, else whoever
 *  linked it, within 7 days). Unlinking (raId null) only takes the link off. */
export async function linkRa(incidentId: number, raId: number | null, byUserId: number, now = new Date()) {
  const inc = await prisma.incident.findUnique({ where: { id: incidentId }, select: { id: true, year: true, number: true, raId: true, productionId: true, hsCompanyId: true, entity: { select: { slug: true } } } });
  if (!inc) return { error: "Not found" };
  if (raId == null) { await prisma.incident.update({ where: { id: inc.id }, data: { raId: null } }); return { ok: true }; }
  const ra = await prisma.hsRiskAssessment.findUnique({ where: { id: raId }, select: { id: true, ref: true, title: true, status: true, reviewDue: true, companyId: true } });
  if (!ra || ra.status === "archived") return { error: "Pick a risk assessment from the register" };
  if (inc.raId === ra.id) return { ok: true };
  const ref = incidentRef(inc);
  const lead = await prisma.hsRole.findFirst({ where: { companyId: ra.companyId, userId: { not: null } }, orderBy: { sortOrder: "asc" }, select: { userId: true } });
  const ownerId = lead?.userId ?? byUserId;
  const text = `Review ${ra.ref} ${ra.title} after ${ref}`;
  await prisma.$transaction([
    prisma.incident.update({ where: { id: inc.id }, data: { raId: ra.id, ...(await openStatus(inc.id)) } }),
    prisma.hsRiskAssessment.update({ where: { id: ra.id }, data: { reviewDue: ra.reviewDue && ra.reviewDue < now ? ra.reviewDue : now, reviewReason: `${ref}: review it after this incident` } }),
    prisma.incidentAction.create({ data: { incidentId: inc.id, text, ownerId, dueDate: new Date(now.getTime() + 7 * DAY) } }),
  ]);
  if (ownerId !== byUserId) await notify([ownerId], { kind: "hs_ra", title: `${ra.ref} reopened by ${ref}`, body: text, link: `/health-safety/risk-assessments/${ra.id}` }).catch(() => null);
  return { ok: true, path: incidentPath(inc) };
}
async function openStatus(id: number) {
  const i = await prisma.incident.findUnique({ where: { id }, select: { status: true } });
  return i?.status === "open" ? { status: "investigating" } : {};
}

// ── Toolbox talks ─────────────────────────────────────────────────────────────
export async function toolboxPage(userId: number, role: string, limit: number[] | null) {
  const [access, all] = await Promise.all([hsAccess(userId, role), hsCompanies()]);
  const companies = visibleCompanies(all, limit);
  const talks = await prisma.hsToolboxTalk.findMany({
    where: { companyId: { in: companies.map(c => c.id) } }, orderBy: [{ givenOn: "desc" }, { id: "desc" }], take: 200,
    include: { company: { select: { code: true, name: true } }, ra: { select: { id: true, ref: true, title: true } }, attendees: { orderBy: [{ name: "asc" }] } },
  });
  const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });
  const lead = access.admin || access.groupLead;
  return {
    me: { id: userId, lead, editCompanyIds: companies.filter(c => canEdit(access, c.id)).map(c => c.id) },
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    staff: staff.map(s => ({ id: s.id, name: s.name || s.email })),
    ras: await raOptions(limit),
    talks: talks.map(t => ({
      id: t.id, topic: t.topic, place: t.place, givenOn: t.givenOn.toISOString(), givenBy: t.givenByName, notes: t.notes, company: t.company, companyId: t.companyId, ra: t.ra,
      manage: lead || canEdit(access, t.companyId) || t.givenById === userId,
      attendees: t.attendees.map(a => ({ id: a.id, userId: a.userId, name: a.name, signedAt: a.signedAt?.toISOString() ?? null, via: a.via })),
    })),
  };
}
export type ToolboxPage = Awaited<ReturnType<typeof toolboxPage>>;

/** Read a talk from a form: topic, date (YYYY-MM-DD, not in the future), where, notes. */
export function readTalk(b: Record<string, unknown>, now = new Date()): { error: string } | { topic: string; place: string | null; givenOn: Date; notes: string | null } {
  const topic = typeof b.topic === "string" ? b.topic.trim().slice(0, 160) : "";
  if (!topic) return { error: "What was the talk about?" };
  if (typeof b.givenOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.givenOn)) return { error: "When was it given?" };
  const givenOn = new Date(`${b.givenOn}T12:00:00Z`);
  if (Number.isNaN(givenOn.getTime()) || givenOn.getTime() > now.getTime() + DAY) return { error: "That date is in the future" };
  const t = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  return { topic, place: t(b.place, 120), givenOn, notes: t(b.notes, 2000) };
}

// ── My H&S (board 7) ──────────────────────────────────────────────────────────
export async function myHs(userId: number, role: string, limit: number[] | null, now = new Date()) {
  const [access, all, me] = await Promise.all([hsAccess(userId, role), hsCompanies(), prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true, homeEntityId: true } })]);
  const companies = visibleCompanies(all, limit);
  const myCompany = companies.find(c => access.companyIds.includes(c.id)) ?? companies.find(c => c.entityId != null && c.entityId === me?.homeEntityId) ?? null;

  // To read and sign: the group policy, risk assessments I'm on the list for, toolbox talks I was at
  const [policy, raReads, talks] = await Promise.all([
    currentPolicy(),
    prisma.hsRaReader.findMany({ where: { userId, assessment: { status: "current" } }, select: { signedAt: true, assessment: { select: { id: true, ref: true, title: true } } } }),
    prisma.hsToolboxAttendee.findMany({ where: { userId, talk: { givenOn: { gte: new Date(now.getTime() - 90 * DAY) } } }, select: { id: true, signedAt: true, talk: { select: { id: true, topic: true, givenOn: true } } }, orderBy: { talk: { givenOn: "desc" } } }),
  ]);
  const packs = await myPacksToRead(userId); // stage 7: show H&S packs I'm on the read list for
  const policyRead = policy ? await prisma.hsPolicyRead.findUnique({ where: { versionId_userId: { versionId: policy.id, userId } }, select: { signedAt: true } }) : null;
  const toSign = [
    ...(policy ? [{ key: `policy${policy.id}`, what: `Group H&S policy (version ${policy.number})`, status: policyRead ? "signed" : "sign", href: "/health-safety/policy", talkId: null as number | null }] : []),
    ...raReads.map(r => ({ key: `ra${r.assessment.id}`, what: `${r.assessment.ref} ${r.assessment.title}`, status: r.signedAt ? "signed" : "sign", href: `/health-safety/risk-assessments/${r.assessment.id}`, talkId: null })),
    ...packs.map(p => ({ key: `pack${p.packId}`, what: `${p.show}: show H&S pack`, status: p.signedAt ? "signed" : "sign", href: `/health-safety/show-rams/read/${p.packId}`, talkId: null })),
    ...talks.map(t => ({ key: `tb${t.id}`, what: `Toolbox talk, ${t.talk.givenOn.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}: ${t.talk.topic}`, status: t.signedAt ? "signed" : "sign", href: "/health-safety/toolbox", talkId: t.talk.id })),
  ].sort((a, b) => (a.status === b.status ? 0 : a.status === "sign" ? -1 : 1));

  // My tickets: staff tickets, and the tickets on my crew record if I have one
  const types: TicketType[] = await prisma.hsTicketType.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, kinds: true, words: true } });
  const [staffT, crew] = await Promise.all([
    prisma.hsTicket.findMany({ where: { userId }, select: { id: true, typeId: true, title: true, expiresAt: true } }),
    prisma.crew.findFirst({ where: { userId }, select: { qualifications: { select: { id: true, kind: true, title: true, expiresAt: true } } } }),
  ]);
  const held = [
    ...staffT.map(t => ({ typeIds: [t.typeId], title: t.title, expiresAt: t.expiresAt?.toISOString() ?? null })),
    ...(crew?.qualifications ?? []).map(q => ({ typeIds: typesFor({ kind: q.kind, title: q.title }, types), title: q.title, expiresAt: q.expiresAt?.toISOString() ?? null })),
  ];
  const tickets = types.flatMap(t => {
    const best = bestTicket(held.filter(h => h.typeIds.includes(t.id)));
    if (!best) return [];
    const left = daysLeft(best.expiresAt, now);
    return [{ name: t.name, expiresAt: best.expiresAt, state: left == null ? "ok" : left < 0 ? "expired" : left <= TICKET_WARN_DAYS ? "expiring" : "ok" }];
  });

  // On site today: each site's arrangements (first aider, fire marshal, assembly point…)
  const [sites, lines] = await Promise.all([
    prisma.hsSite.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true, companyId: true } }),
    prisma.hsArrangement.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { label: true, values: true } }),
  ]);
  const onSite = sites.map(s => ({
    id: s.id, name: s.name, companyId: s.companyId,
    lines: lines.map(l => ({ label: l.label, value: parseValues(l.values)[String(s.id)] ?? "" })).filter(l => l.value),
  }));
  const mySite = onSite.find(s => s.companyId === myCompany?.id) ?? onSite[0] ?? null;

  const mine = await prisma.incident.findMany({ where: { reportedById: userId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, year: true, number: true, kind: true, status: true, productionId: true, hsCompanyId: true, entity: { select: { slug: true } }, createdAt: true } });
  return {
    me: { name: me?.name || me?.email || "", companyId: myCompany?.id ?? null },
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    toSign, tickets, sites: onSite, siteId: mySite?.id ?? null,
    reported: mine.map(i => ({ id: i.id, ref: incidentRef(i), kind: i.kind, status: i.status, href: incidentPath(i), at: i.createdAt.toISOString() })),
  };
}
export type MyHs = Awaited<ReturnType<typeof myHs>>;
