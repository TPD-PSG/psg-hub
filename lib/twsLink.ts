// Replacing TeamTrack, TWS stage part a (7 Dec 2026): linking a TWS staff profile to the crew
// directory, so one person has one record: one set of qualifications, one crew app login later on.
// "Link a PSG freelancer" finds them in the directory; someone new to PSG is added to the directory as
// TWS-only. Each company keeps its own rates: TWS rates stay on the profile, PSG rates on the crew
// record, and neither side sees the other's (Toby's answer 14: only "Also works for PSG/TWS").
import { prisma } from "@/lib/prisma";
import { qualState } from "@/lib/crewCore";
import { departmentLabel } from "@/lib/staffing";

const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Who in the crew directory this profile could be: same email first, then by name. No rates or contact details. */
export async function linkCandidates(profile: { name: string; email: string | null }, q: string) {
  const term = clean(q || profile.name);
  const rows = await prisma.crew.findMany({
    where: { OR: [...(profile.email ? [{ email: { equals: profile.email.toLowerCase() } }] : []), ...(term.length >= 2 ? [{ name: { contains: term } }] : [])] },
    select: { id: true, name: true, email: true, discipline: true, workerType: true, worksFor: true, staffProfiles: { select: { entityId: true } } },
    take: 20, orderBy: { name: "asc" },
  });
  const same = (e: string | null) => !!profile.email && !!e && e.toLowerCase() === profile.email.toLowerCase();
  return rows
    .map(c => ({ id: c.id, name: c.name, discipline: c.discipline, workerType: c.workerType, worksFor: c.worksFor, sameEmail: same(c.email) }))
    .sort((a, b) => Number(b.sameEmail) - Number(a.sameEmail) || a.name.localeCompare(b.name));
}

/**
 * One person, one login (TWS stage part c, Toby's answer: the Hub login opens both). Once a profile is
 * linked: a workshop freelancer's login on the profile's email becomes their crew app login too; a
 * crew app login is let into this workshop's My work (its home company, if it has none yet).
 */
export async function connectLogin(profileId: number) {
  const p = await prisma.staffProfile.findUnique({ where: { id: profileId }, select: { entityId: true, email: true, crewId: true } });
  if (!p?.crewId) return;
  const c = await prisma.crew.findUnique({ where: { id: p.crewId }, select: { id: true, userId: true } });
  if (!c) return;
  if (!c.userId && p.email) {
    const u = await prisma.user.findUnique({ where: { email: p.email.toLowerCase() }, select: { id: true, role: true, crewEntry: { select: { id: true } } } });
    if (u && (u.role === "freelancer" || u.role === "crew") && !u.crewEntry) await prisma.crew.update({ where: { id: c.id }, data: { userId: u.id } });
    return;
  }
  if (c.userId) await prisma.user.updateMany({ where: { id: c.userId, role: "crew", homeEntityId: null }, data: { homeEntityId: p.entityId } });
}

/** Link a profile to a crew record; they now work for both if they were PSG-only. */
export async function linkProfile(profileId: number, crewId: number) {
  const p = await prisma.staffProfile.findUnique({ where: { id: profileId }, select: { id: true, entityId: true, crewId: true } });
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, worksFor: true } });
  if (!p || !c) return { error: "Not found", status: 404 };
  if (p.crewId === c.id) return { ok: true as const };
  if (await prisma.staffProfile.count({ where: { entityId: p.entityId, crewId: c.id, id: { not: p.id } } })) return { error: "Another profile here is already linked to them", status: 409 };
  await prisma.staffProfile.update({ where: { id: p.id }, data: { crewId: c.id } });
  if (c.worksFor === "psg") await prisma.crew.update({ where: { id: c.id }, data: { worksFor: "both" } });
  await connectLogin(p.id);
  return { ok: true as const };
}

/** Someone new to PSG: add them to the crew directory as a TWS freelancer, and link them. */
export async function addToDirectory(profileId: number) {
  const p = await prisma.staffProfile.findUnique({ where: { id: profileId }, select: { id: true, name: true, email: true, phone: true, primaryDiscipline: true, crewId: true } });
  if (!p) return { error: "Not found", status: 404 };
  if (p.crewId) return { error: "They're already linked", status: 409 };
  if (p.email && (await prisma.crew.count({ where: { email: p.email.toLowerCase() } }))) return { error: "Someone in the crew directory already has that email: link them instead", status: 409 };
  const c = await prisma.crew.create({
    data: { name: p.name, email: p.email?.toLowerCase() ?? null, phone: p.phone, discipline: departmentLabel(p.primaryDiscipline) || "Workshop", workerType: "freelancer", isFreelance: true, worksFor: "tws" },
    select: { id: true },
  });
  await prisma.staffProfile.update({ where: { id: p.id }, data: { crewId: c.id } });
  await connectLogin(p.id);
  return { ok: true as const, crewId: c.id };
}

/** Undo a link. They go back to PSG-only if no other TWS profile points at them. */
export async function unlinkProfile(profileId: number) {
  const p = await prisma.staffProfile.findUnique({ where: { id: profileId }, select: { id: true, crewId: true } });
  if (!p) return { error: "Not found", status: 404 };
  if (!p.crewId) return { ok: true as const };
  await prisma.staffProfile.update({ where: { id: p.id }, data: { crewId: null } });
  const c = await prisma.crew.findUnique({ where: { id: p.crewId }, select: { id: true, worksFor: true, staffProfiles: { select: { id: true } } } });
  if (c && c.worksFor === "both" && !c.staffProfiles.length) await prisma.crew.update({ where: { id: c.id }, data: { worksFor: "psg" } });
  return { ok: true as const };
}

/** What a TWS profile shows of its linked record: shared tickets and the app login. No PSG rates or jobs. */
export async function linkedView(crewId: number | null) {
  if (!crewId) return null;
  const c = await prisma.crew.findUnique({
    where: { id: crewId },
    select: { id: true, name: true, worksFor: true, userId: true, insuranceExpiry: true, workerType: true, qualifications: { select: { title: true, expiresAt: true }, orderBy: { title: "asc" } } },
  });
  if (!c) return null;
  return {
    crewId: c.id, name: c.name, alsoPsg: c.worksFor === "both" || c.worksFor === "psg", appLogin: !!c.userId,
    tickets: [
      ...(c.workerType === "freelancer" ? [{ title: "Public liability insurance", expiresAt: c.insuranceExpiry?.toISOString().slice(0, 10) ?? null, state: c.insuranceExpiry ? qualState(c.insuranceExpiry) : "missing" }] : []),
      ...c.qualifications.map(q => ({ title: q.title, expiresAt: q.expiresAt?.toISOString().slice(0, 10) ?? null, state: qualState(q.expiresAt) })),
    ],
  };
}
